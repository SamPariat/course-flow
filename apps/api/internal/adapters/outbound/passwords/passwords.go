// cspell:words argon2id

// Package passwords hashes and compares passwords with argon2id.
package passwords

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/argon2"
	"golang.org/x/text/unicode/norm"

	"github.com/SamPariat/course-flow/apps/api/internal/domain/identity"
)

const (
	saltBytes = 16
	keyBytes  = 32

	defaultMemoryKiB = 19 * 1024
	defaultRounds    = 2
	defaultLanes     = 1
	// The server has 512 MB, so few are worked on at once.
	defaultAtOnce = 2
	defaultWait   = 10 * time.Second
	// What a request still needs after its turn: the hashing on a small server, and what comes after it.
	defaultReserve = 12 * time.Second
)

// What a stored hash may ask for. It is read back from the database, and a row gone wrong must not be able to ask for
// gigabytes of memory or hours of work.
const (
	mostMemoryKiB = 64 * 1024
	mostRounds    = 10
	mostLanes     = 4
	// Argon2 asks for 8 KiB at least for each lane.
	memoryPerLane = 8

	shortestSalt, longestSalt = 8, 64
	shortestKey, longestKey   = 16, 64
	longestHash               = 256
)

var errUnreadable = errors.New("a stored password hash cannot be read")

// Settings says what one hash costs, how many are worked on at once and how long the others wait.
type Settings struct {
	MemoryKiB uint32
	Rounds    uint32
	Lanes     uint8
	AtOnce    int
	Wait      time.Duration
	// Reserve is what a request keeps of its time: the wait for a turn ends this long before its deadline.
	Reserve time.Duration
}

// DefaultSettings returns what the API runs with. Tests that sign in often pass cheaper ones to New.
func DefaultSettings() Settings {
	return Settings{
		MemoryKiB: defaultMemoryKiB,
		Rounds:    defaultRounds,
		Lanes:     defaultLanes,
		AtOnce:    defaultAtOnce,
		Wait:      defaultWait,
		Reserve:   defaultReserve,
	}
}

// cost is the part of the settings that is written into each hash.
type cost struct {
	memory, rounds uint32
	lanes          uint8
}

// Passwords implements ports.Passwords.
type Passwords struct {
	cost    cost
	wait    time.Duration
	reserve time.Duration
	turns   *turns
	// derive is argon2id. Tests of the turns put something in its place.
	derive func(password, salt []byte, with cost, length uint32) []byte
}

// New returns a hasher.
func New(settings Settings) *Passwords {
	return &Passwords{
		cost:    cost{memory: settings.MemoryKiB, rounds: settings.Rounds, lanes: settings.Lanes},
		wait:    settings.Wait,
		reserve: settings.Reserve,
		turns:   newTurns(settings.AtOnce),
		derive:  derive,
	}
}

func derive(password, salt []byte, with cost, length uint32) []byte {
	return argon2.IDKey(password, salt, with.rounds, with.memory, with.lanes, length)
}

// Hash implements ports.Passwords.
func (p *Passwords) Hash(
	ctx context.Context, caller string, password identity.Secret,
) (identity.PasswordHash, error) {
	salt := make([]byte, saltBytes)
	// Read never fails: it stops the program when the system has no randomness to give.
	_, _ = rand.Read(salt)

	key, err := p.inTurn(ctx, caller, password, salt, p.cost, keyBytes)
	if err != nil {
		return identity.PasswordHash{}, fmt.Errorf("hash a password: %w", err)
	}

	return identity.NewPasswordHash(fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, p.cost.memory, p.cost.rounds, p.cost.lanes,
		base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(key))), nil
}

// Matches implements ports.Passwords.
func (p *Passwords) Matches(
	ctx context.Context, caller string, password identity.Secret, hash identity.PasswordHash,
) (bool, error) {
	// For somebody without a password the same work is done, with a salt and an answer that are thrown away.
	stored := storedHash{cost: p.cost, salt: make([]byte, saltBytes), key: make([]byte, keyBytes)}

	if !hash.IsEmpty() {
		read, err := parse(hash.Reveal())
		if err != nil {
			return false, fmt.Errorf("compare a password: %w", err)
		}

		stored = read
	}

	//nolint:gosec // parse keeps the length to longestKey.
	key, err := p.inTurn(ctx, caller, password, stored.salt, stored.cost, uint32(len(stored.key)))
	if err != nil {
		return false, fmt.Errorf("compare a password: %w", err)
	}

	return subtle.ConstantTimeCompare(key, stored.key) == 1 && !hash.IsEmpty(), nil
}

// inTurn derives a key when there is a turn. The password is brought to one Unicode form first, because keyboards
// differ in how they send the same letter.
func (p *Passwords) inTurn(
	ctx context.Context, caller string, password identity.Secret, salt []byte, with cost, length uint32,
) ([]byte, error) {
	if err := p.turns.take(ctx, caller, p.wait, p.reserve); err != nil {
		return nil, err
	}

	defer p.turns.release()

	return p.derive(norm.NFC.Bytes([]byte(password.Reveal())), salt, with, length), nil
}

type storedHash struct {
	cost      cost
	salt, key []byte
}

// parse reads the usual text form: $argon2id$v=19$m=19456,t=2,p=1$salt$key. Its errors hold nothing of what was read.
func parse(text string) (storedHash, error) {
	if len(text) > longestHash {
		return storedHash{}, errUnreadable
	}

	parts := strings.Split(text, "$")
	if len(parts) != 6 || parts[0] != "" || parts[1] != "argon2id" || parts[2] != "v="+strconv.Itoa(argon2.Version) {
		return storedHash{}, errUnreadable
	}

	with, ok := parseCost(parts[3])
	if !ok {
		return storedHash{}, errUnreadable
	}

	salt, saltOK := decode(parts[4], shortestSalt, longestSalt)
	key, keyOK := decode(parts[5], shortestKey, longestKey)

	if !saltOK || !keyOK {
		return storedHash{}, errUnreadable
	}

	return storedHash{cost: with, salt: salt, key: key}, nil
}

func parseCost(text string) (cost, bool) {
	// Memory, rounds and lanes, in this order.
	const settings = 3

	fields := strings.Split(text, ",")
	if len(fields) != settings {
		return cost{memory: 0, rounds: 0, lanes: 0}, false
	}

	lanes, lanesOK := number(fields[2], "p=", 1, mostLanes)
	rounds, roundsOK := number(fields[1], "t=", 1, mostRounds)
	memory, memoryOK := number(fields[0], "m=", memoryPerLane*max(lanes, 1), mostMemoryKiB)

	//nolint:gosec // number keeps lanes to mostLanes.
	return cost{memory: memory, rounds: rounds, lanes: uint8(lanes)}, lanesOK && roundsOK && memoryOK
}

func number(field, name string, least, most uint32) (uint32, bool) {
	digits, named := strings.CutPrefix(field, name)
	value, err := strconv.ParseUint(digits, 10, 32)

	return uint32(value), named && err == nil && value >= uint64(least) && value <= uint64(most)
}

func decode(text string, least, most int) ([]byte, bool) {
	decoded, err := base64.RawStdEncoding.Strict().DecodeString(text)

	return decoded, err == nil && len(decoded) >= least && len(decoded) <= most
}
