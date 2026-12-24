package postgres

import (
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/SamPariat/course-flow/apps/api/internal/platform/logging"
)

// Server is one place that a connection may be made to.
type Server struct {
	Host      string
	Port      uint16
	Encrypted bool
}

// Servers reads where an address leads, with the driver's own reader, so that nothing the driver does is missed. There
// is more than one for several hosts, and when sslmode lets the driver go on without encryption.
func Servers(url logging.Secret) ([]Server, error) {
	config, err := pgxpool.ParseConfig(url.Reveal())
	if err != nil {
		return nil, errBadURL
	}

	connection := config.ConnConfig
	servers := []Server{{Host: connection.Host, Port: connection.Port, Encrypted: connection.TLSConfig != nil}}

	for _, other := range connection.Fallbacks {
		servers = append(servers, Server{Host: other.Host, Port: other.Port, Encrypted: other.TLSConfig != nil})
	}

	return servers, nil
}
