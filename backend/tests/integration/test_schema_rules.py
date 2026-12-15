# Copyright Semester Garden contributors
"""Raw SQL, bypassing Pydantic, that MySQL must refuse (and a few it must accept)."""

from datetime import timedelta
from decimal import Decimal

from sqlalchemy import Connection, text

from tests.integration import seed
from tests.integration.seed import insert, refused

# --- NOT NULL, ENUM, defaults ---------------------------------------------------------------


def test_not_null_is_enforced(conn: Connection) -> None:
    """A user without a display name is refused."""
    refused(conn, "INSERT INTO users (email, password_hash) VALUES ('a@b.co', 'x')")


def test_enum_rejects_unknown_values(conn: Connection) -> None:
    """Strict mode refuses a status outside the ENUM."""
    refused(conn, "UPDATE users SET status = 'banned' WHERE id = :id", id=seed.user(conn))


def test_new_users_default_to_pending_with_version_zero(conn: Connection) -> None:
    """Defaults are set by the database itself."""
    uid = insert(conn, "users", email="d@example.org", display_name="D", password_hash="x")
    row = conn.execute(
        text("SELECT status, token_version FROM users WHERE id = :i"), {"i": uid}
    ).one()
    assert tuple(row) == ("pending", 0)


# --- UNIQUE -----------------------------------------------------------------------------------


def test_duplicate_email_is_refused(conn: Connection) -> None:
    """The same address twice is refused; upper case is refused by the lower-case CHECK."""
    seed.user(conn, email="same@example.org")
    refused(
        conn,
        "INSERT INTO users (email, display_name, password_hash)"
        " VALUES ('same@example.org','D','x')",
    )
    refused(
        conn,
        "INSERT INTO users (email, display_name, password_hash)"
        " VALUES ('SAME@example.org','D','x')",
    )


def test_emails_differing_only_by_accent_are_different_rows(conn: Connection) -> None:
    """Exact collation: ``asha`` and ``\u00e4sha`` are two accounts; a lookup finds one."""
    plain = seed.user(conn, email="asha@example.org")
    accented = seed.user(conn, email="\u00e4sha@example.org")
    assert plain != accented
    found = (
        conn.execute(text("SELECT id FROM users WHERE email = :e"), {"e": "asha@example.org"})
        .scalars()
        .all()
    )
    assert found == [plain]


def test_display_names_with_hidden_characters_are_refused(conn: Connection) -> None:
    """Newlines, zero-width spaces and bidi overrides are refused; real names (Hindi too) pass."""
    hidden = (
        "Asha\nRao",
        "As\u200bha",
        "\u202eevil",
        "\u0301",
        "\u200d",  # only a joiner
        "\u200c\u200d",
        "As\u2066ha",
        "As\ufeffha",
        "As\u200b\u200dha",  # a joiner does not excuse a zero-width space beside it
    )
    for n, bad in enumerate(hidden):
        refused(
            conn,
            "INSERT INTO users (email, display_name, password_hash) VALUES (:e, :n, 'x')",
            e=f"n{n}@example.org",
            n=bad,
        )
    seed.user(conn, display_name="\u0906\u0936\u093e \u0930\u093e\u0935")
    seed.user(conn, display_name="J\u00fcrgen O'Neil-Smith")
    # Joiners shape Indic conjuncts, so they are allowed inside a name.
    seed.user(conn, display_name="\u0915\u094d\u200d\u0937")
    seed.user(conn, display_name="\u0915\u094d\u200c\u0937 Rao")


def test_external_ids_compare_case_sensitively(conn: Connection) -> None:
    """Two YouTube video IDs that differ only by case are different lectures."""
    pid = seed.playlist(conn, seed.subject(conn, seed.user(conn)))
    for position, video_id in enumerate(("abcdefghijk", "ABCDEFGHIJK"), start=1):
        insert(
            conn,
            "lectures",
            playlist_id=pid,
            source_video_id=video_id,
            title="L",
            position=position,
        )


def test_email_columns_use_exact_collation(conn: Connection) -> None:
    """The collation sticks on every column that is looked up by value."""
    rows = conn.execute(
        text(
            "SELECT table_name, column_name, collation_name FROM information_schema.columns"
            " WHERE table_schema = DATABASE() AND column_name IN"
            " ('email', 'source_playlist_id', 'source_video_id')"
        )
    ).all()
    assert {(r[0], r[1]) for r in rows} == {
        ("users", "email"),
        ("login_attempts", "email"),
        ("playlists", "source_playlist_id"),
        ("lectures", "source_video_id"),
    }
    assert {r[2] for r in rows} == {"utf8mb4_bin"}


def test_composite_unique_topic_position(conn: Connection) -> None:
    """Two topics of a subject cannot share a position."""
    sid = seed.subject(conn, seed.user(conn))
    seed.topic(conn, sid, position=1)
    refused(
        conn,
        "INSERT INTO topics (subject_id, title, position, estimated_minutes) "
        "VALUES (:s,'Other',1,30)",
        s=sid,
    )


# --- CHECK ------------------------------------------------------------------------------------


def test_check_numeric_range(conn: Connection) -> None:
    """Topic estimates must be 5 to 6000 minutes."""
    sid = seed.subject(conn, seed.user(conn))
    refused(
        conn,
        "INSERT INTO topics (subject_id, title, position, estimated_minutes) VALUES (:s,'T',1,4)",
        s=sid,
    )


def test_check_nonblank_text(conn: Connection) -> None:
    """Blank names are refused ("text!")."""
    refused(
        conn,
        "INSERT INTO subjects (code,name,short_name,flower_color,created_by) "
        "VALUES ('C','   ','S','rose',:u)",
        u=seed.user(conn),
    )


def test_check_email_shape(conn: Connection) -> None:
    """An email needs a name, an at sign and a dotted domain."""
    refused(conn, "INSERT INTO users (email,display_name,password_hash) VALUES ('nope','D','x')")


def test_check_regex_isbn(conn: Connection) -> None:
    """ISBNs are 10 or 13 digits without hyphens."""
    sid = seed.subject(conn, seed.user(conn))
    refused(
        conn,
        "INSERT INTO books (subject_id,title,authors,isbn) VALUES (:s,'B','A','978-0-13-110362-7')",
        s=sid,
    )


def test_check_cross_column_plan_dates(conn: Connection) -> None:
    """A plan cannot end before it starts."""
    refused(
        conn,
        "INSERT INTO plans (user_id,title,start_date,end_date,hours_per_day,study_days) "
        "VALUES (:u,'P','2026-02-01','2026-01-01',3,'mon')",
        u=seed.user(conn),
    )


def test_check_conditional_pyq_needs_year_session_duration_marks(conn: Connection) -> None:
    """A past paper without its exam details is refused."""
    sid = seed.subject(conn, seed.user(conn))
    refused(
        conn,
        "INSERT INTO question_sets (subject_id,kind,title) VALUES (:s,'pyq','2024 paper')",
        s=sid,
    )


def test_check_access_request_decision_matches_status(conn: Connection) -> None:
    """A pending request cannot already carry a decision."""
    uid = seed.user(conn, status="pending")
    refused(
        conn,
        "INSERT INTO access_requests (user_id,status,decided_by,decided_at,ip) "
        "VALUES (:u,'pending',:u,NOW(6),:ip)",
        u=uid,
        ip=b"\x7f\x00\x00\x01",
    )


def test_check_utr_shape(conn: Connection) -> None:
    """A UTR reference must be 6 to 35 letters or digits."""
    refused(
        conn,
        "INSERT INTO access_requests (user_id,upi_reference,ip) VALUES (:u,'12 34',:ip)",
        u=seed.user(conn),
        ip=b"\x7f\x00\x00\x01",
    )


def test_invite_used_columns_move_together(conn: Connection) -> None:
    """used_by without used_at is refused."""
    admin = seed.user(conn)
    refused(
        conn,
        "INSERT INTO invites (code_hash,created_by,used_by,expires_at,created_at) "
        "VALUES (REPEAT('a',64),:a,:a,'2030-01-01','2026-01-01')",
        a=admin,
    )


def test_invite_expiry_must_follow_creation(conn: Connection) -> None:
    """An invite that expires before it was created is refused."""
    refused(
        conn,
        "INSERT INTO invites (code_hash,created_by,expires_at,created_at) "
        "VALUES (REPEAT('b',64),:a,'2020-01-01','2026-01-01')",
        a=seed.user(conn),
    )


# --- app_settings (known problem a) ----------------------------------------------------------


def test_settings_row_is_seeded_invite_only(conn: Connection) -> None:
    """The seeded row passes its own CHECK because it starts as invite_only."""
    row = conn.execute(text("SELECT id, signup_mode, upi_id FROM app_settings")).all()
    assert [tuple(r) for r in row] == [(1, "invite_only", None)]


def test_settings_require_a_upi_id_unless_invite_only(conn: Connection) -> None:
    """request_only without a UPI ID is refused."""
    refused(conn, "UPDATE app_settings SET signup_mode = 'request_only' WHERE id = 1")


def test_settings_accept_request_mode_with_valid_upi_id(conn: Connection) -> None:
    """With a valid UPI ID the mode may change."""
    conn.execute(
        text(
            "UPDATE app_settings SET signup_mode='both', upi_id='shop@okbank', "
            "amount_inr=99.5 WHERE id=1"
        )
    )


def test_settings_reject_bad_upi_id_and_zero_amount_and_second_row(conn: Connection) -> None:
    """UPI regex, positive amount and single-row rules."""
    refused(conn, "UPDATE app_settings SET upi_id = 'no at sign' WHERE id = 1")
    refused(conn, "UPDATE app_settings SET amount_inr = 0 WHERE id = 1")
    refused(conn, "INSERT INTO app_settings (id) VALUES (2)")


# --- Foreign keys and delete rules ------------------------------------------------------------


def test_foreign_key_refuses_missing_parent(conn: Connection) -> None:
    """A topic of a subject that does not exist is refused."""
    refused(
        conn,
        "INSERT INTO topics (subject_id,title,position,estimated_minutes) VALUES (999999,'T',1,30)",
    )


def test_deleting_a_lecture_with_student_notes_is_refused(conn: Connection) -> None:
    """Personal-to-catalog FKs are RESTRICT, so notes are never silently lost."""
    admin = seed.user(conn)
    lec = seed.lecture(conn, seed.playlist(conn, seed.subject(conn, admin)))
    insert(
        conn, "lecture_notes", user_id=seed.user(conn), lecture_id=lec, at_seconds=5, body="mine"
    )
    refused(conn, "DELETE FROM lectures WHERE id = :l", l=lec)


def test_deleting_a_subject_students_are_enrolled_in_is_refused(conn: Connection) -> None:
    """The enrolment blocks deleting the subject."""
    sid = seed.subject(conn, seed.user(conn))
    insert(conn, "enrollments", user_id=seed.user(conn), subject_id=sid)
    refused(conn, "DELETE FROM subjects WHERE id = :s", s=sid)


def test_deleting_a_topic_with_student_progress_is_refused(conn: Connection) -> None:
    """Topic progress blocks deletion of the topic."""
    tid = seed.topic(conn, seed.subject(conn, seed.user(conn)))
    insert(conn, "user_topics", user_id=seed.user(conn), topic_id=tid)
    refused(conn, "DELETE FROM topics WHERE id = :t", t=tid)


def test_unused_catalog_rows_cascade_and_archive_columns_exist(conn: Connection) -> None:
    """With no student data a subject deletes together with its topics."""
    sid = seed.subject(conn, seed.user(conn))
    seed.topic(conn, sid)
    conn.execute(text("DELETE FROM subjects WHERE id = :s"), {"s": sid})
    assert (
        conn.execute(text("SELECT COUNT(*) FROM topics WHERE subject_id=:s"), {"s": sid}).scalar()
        == 0
    )
    cols = {
        r[0]
        for r in conn.execute(
            text(
                "SELECT table_name FROM information_schema.columns WHERE table_schema = DATABASE() "
                "AND column_name = 'archived_at'"
            )
        )
    }
    assert cols == {
        "subjects",
        "topics",
        "books",
        "playlists",
        "lectures",
        "question_sets",
        "questions",
    }


def test_deleting_a_plan_with_sessions_is_refused(conn: Connection) -> None:
    """Known problem b: sessions keep the plan alive until the use case detaches them."""
    uid = seed.user(conn)
    pid = seed.plan(conn, uid)
    tid = seed.topic(conn, seed.subject(conn, uid))
    insert(
        conn,
        "study_sessions",
        user_id=uid,
        plan_id=pid,
        topic_id=tid,
        status="done",
        logged_minutes=30,
    )
    refused(conn, "DELETE FROM plans WHERE id = :p", p=pid)
    conn.execute(text("UPDATE study_sessions SET plan_id = NULL WHERE user_id = :u"), {"u": uid})
    conn.execute(text("DELETE FROM plans WHERE id = :p"), {"p": pid})


def test_session_cannot_point_at_another_users_plan(conn: Connection) -> None:
    """The composite (plan_id, user_id) FK refuses a cross-account link."""
    owner, other = seed.user(conn), seed.user(conn)
    pid = seed.plan(conn, owner)
    tid = seed.topic(conn, seed.subject(conn, owner))
    refused(
        conn,
        "INSERT INTO study_sessions (user_id,plan_id,topic_id,status) VALUES (:o,:p,:t,'planned')",
        o=other,
        p=pid,
        t=tid,
    )


def test_recall_result_cannot_point_at_another_users_checkpoint(conn: Connection) -> None:
    """Account isolation for child rows: the composite FK refuses it."""
    owner, intruder = seed.user(conn), seed.user(conn)
    lec = seed.lecture(conn, seed.playlist(conn, seed.subject(conn, owner)))
    checkpoint = insert(
        conn, "recall_checkpoints", user_id=owner, lecture_id=lec, at_seconds=1, question="Why?"
    )
    refused(
        conn,
        "INSERT INTO recall_results (checkpoint_id,user_id,result) VALUES (:c,:u,'recalled')",
        c=checkpoint,
        u=intruder,
    )
    insert(conn, "recall_results", checkpoint_id=checkpoint, user_id=owner, result="recalled")


def test_ai_calls_survive_user_deletion_with_null_user(conn: Connection) -> None:
    """SET NULL keeps cost history (no CHECK sits on that column)."""
    uid = seed.user(conn)
    cid = insert(
        conn,
        "ai_calls",
        user_id=uid,
        feature="chat",
        model="m",
        prompt_version="v1",
        status="ok",
        latency_ms=5,
    )
    conn.execute(text("DELETE FROM users WHERE id = :u"), {"u": uid})
    assert (
        conn.execute(text("SELECT user_id FROM ai_calls WHERE id=:c"), {"c": cid}).scalar() is None
    )


# --- Generated columns with unique indexes (known problem d) ----------------------------------


def test_second_running_session_for_one_student_is_refused(conn: Connection) -> None:
    """At most one running session per student, enforced by a unique virtual column."""
    uid = seed.user(conn)
    tid = seed.topic(conn, seed.subject(conn, uid))
    running = {"user_id": uid, "topic_id": tid, "status": "running", "started_at": seed.NOW}
    insert(conn, "study_sessions", **running)
    refused(
        conn,
        "INSERT INTO study_sessions (user_id,topic_id,status,started_at) "
        "VALUES (:u,:t,'running',NOW(6))",
        u=uid,
        t=tid,
    )
    insert(conn, "study_sessions", **{**running, "user_id": seed.user(conn)})


def test_second_open_attempt_for_the_same_paper_is_refused(conn: Connection) -> None:
    """One open attempt per paper per student; another paper or a submitted one is fine."""
    uid = seed.user(conn)
    sid = seed.subject(conn, uid)
    paper = seed.question_set(conn, sid)
    seed.attempt(conn, uid, paper)
    refused(
        conn,
        "INSERT INTO test_attempts "
        "(user_id,set_id,status,ai_consent_at,started_at,deadline_at,max_marks)"
        " VALUES (:u,:s,'in_progress',:t,:t,:d,10)",
        u=uid,
        s=paper,
        t=seed.NOW,
        d=seed.NOW + timedelta(hours=1),
    )
    seed.attempt(conn, uid, seed.question_set(conn, sid))
    seed.attempt(conn, uid, paper, status="submitted")


def test_attempt_consent_deadline_and_score_rules(conn: Connection) -> None:
    """Consent must precede the start, the deadline must follow it, scores stay within max."""
    uid = seed.user(conn)
    paper = seed.question_set(conn, seed.subject(conn, uid))
    base = (
        "INSERT INTO test_attempts "
        "(user_id,set_id,status,ai_consent_at,started_at,deadline_at,max_marks,score) "
    )
    refused(
        conn,
        base + "VALUES (:u,:s,'submitted','2026-01-02','2026-01-01','2026-01-03',10,NULL)",
        u=uid,
        s=paper,
    )
    refused(
        conn,
        base + "VALUES (:u,:s,'submitted','2026-01-01','2026-01-02','2026-01-01',10,NULL)",
        u=uid,
        s=paper,
    )
    refused(
        conn,
        base + "VALUES (:u,:s,'graded','2026-01-01','2026-01-01','2026-01-02',10,11)",
        u=uid,
        s=paper,
    )
    refused(
        conn,
        base + "VALUES (:u,:s,'graded','2026-01-01','2026-01-01','2026-01-02',10,NULL)",
        u=uid,
        s=paper,
    )


# --- Triggers ---------------------------------------------------------------------------------


def test_topic_cannot_depend_on_itself(conn: Connection) -> None:
    """The trigger refuses a self-dependency (the FKs cascade, so no CHECK is possible)."""
    sid = seed.subject(conn, seed.user(conn))
    tid = seed.topic(conn, sid)
    refused(conn, "INSERT INTO topic_dependencies VALUES (:t, :t)", t=tid)
    other = seed.topic(conn, sid, 2)
    conn.execute(text("INSERT INTO topic_dependencies VALUES (:a, :b)"), {"a": tid, "b": other})
    refused(conn, "UPDATE topic_dependencies SET requires_topic_id = topic_id")


def test_book_exercise_question_cannot_carry_prompt_text(conn: Connection) -> None:
    """Book exercises store references only; no book text."""
    uid = seed.user(conn)
    sid = seed.subject(conn, uid)
    book = insert(conn, "books", subject_id=sid, title="B", authors="A")
    exercises = seed.question_set(conn, sid, kind="book_exercise", book_id=book)
    refused(
        conn,
        "INSERT INTO questions (set_id,number,kind,prompt,difficulty,page_no,position) "
        "VALUES (:s,'1','long','Copied book text','easy',10,1)",
        s=exercises,
    )
    refused(
        conn,
        "INSERT INTO questions (set_id,number,kind,difficulty,position) "
        "VALUES (:s,'1','long','easy',1)",
        s=exercises,
    )
    insert(
        conn,
        "questions",
        set_id=exercises,
        number="1",
        kind="long",
        difficulty="easy",
        page_no=10,
        position=1,
    )


def test_normal_question_needs_prompt_and_marks(conn: Connection) -> None:
    """Outside book_exercise sets the prompt and marks are required."""
    paper = seed.question_set(conn, seed.subject(conn, seed.user(conn)))
    refused(
        conn,
        "INSERT INTO questions (set_id,number,kind,difficulty,position) "
        "VALUES (:s,'1','long','easy',1)",
        s=paper,
    )


def test_question_section_must_belong_to_the_same_set(conn: Connection) -> None:
    """A question cannot sit in another paper's section."""
    sid = seed.subject(conn, seed.user(conn))
    first, second = seed.question_set(conn, sid), seed.question_set(conn, sid)
    section = insert(conn, "paper_sections", set_id=first, title="A", position=1)
    refused(
        conn,
        "INSERT INTO questions (set_id,section_id,number,kind,prompt,marks,difficulty,position) "
        "VALUES (:s,:sec,'1','long','p',5,'easy',1)",
        s=second,
        sec=section,
    )


def test_mcq_needs_options_and_answer_key(conn: Connection) -> None:
    """The MCQ CHECK refuses a question without options."""
    paper = seed.question_set(conn, seed.subject(conn, seed.user(conn)))
    refused(
        conn,
        "INSERT INTO questions (set_id,number,kind,prompt,marks,difficulty,position) "
        "VALUES (:s,'1','mcq','p',1,'easy',1)",
        s=paper,
    )


def _answer(conn: Connection, status: str = "in_progress") -> tuple[int, int, int, int]:
    """Create user, 5-mark question and an attempt; return (user, attempt, question, paper)."""
    uid = seed.user(conn)
    paper = seed.question_set(conn, seed.subject(conn, uid))
    qid = seed.question(conn, paper)
    return uid, seed.attempt(conn, uid, paper, status), qid, paper


def test_answer_marks_cannot_exceed_the_question_marks(conn: Connection) -> None:
    """A trigger compares every marks column with the question's marks."""
    uid, att, qid, _ = _answer(conn)
    base = {
        "attempt_id": att,
        "user_id": uid,
        "question_id": qid,
        "mode": "typed",
        "answer_text": "x",
    }
    refused(
        conn,
        "INSERT INTO test_answers (attempt_id,user_id,question_id,mode,answer_text,final_marks) "
        "VALUES (:a,:u,:q,'typed','x',5.5)",
        a=att,
        u=uid,
        q=qid,
    )
    aid = insert(conn, "test_answers", **base, final_marks=5)
    refused(conn, "UPDATE test_answers SET ai_marks = 6 WHERE id = :i", i=aid)


def test_answer_cannot_be_written_after_the_attempt_is_locked(conn: Connection) -> None:
    """Inserts, content edits and deletes are refused once the attempt is no longer in progress."""
    uid, att, qid, paper = _answer(conn)
    aid = insert(
        conn,
        "test_answers",
        attempt_id=att,
        user_id=uid,
        question_id=qid,
        mode="typed",
        answer_text="a",
    )
    other_q = seed.question(conn, paper, position=2)
    conn.execute(text("UPDATE test_attempts SET status='submitted' WHERE id=:a"), {"a": att})
    refused(conn, "UPDATE test_answers SET answer_text = 'changed' WHERE id = :i", i=aid)
    refused(
        conn,
        "INSERT INTO test_answers (attempt_id,user_id,question_id,mode,answer_text) "
        "VALUES (:a,:u,:q,'typed','late')",
        a=att,
        u=uid,
        q=other_q,
    )
    refused(conn, "DELETE FROM test_answers WHERE id = :i", i=aid)
    conn.execute(
        text("UPDATE test_answers SET ai_marks = 4, graded_by = 'gemini' WHERE id = :i"), {"i": aid}
    )


def test_answer_uploads_follow_the_owner(conn: Connection) -> None:
    """An upload cannot hang off another student's answer (composite FK) and size is bounded."""
    uid, att, qid, _ = _answer(conn)
    aid = insert(conn, "test_answers", attempt_id=att, user_id=uid, question_id=qid, mode="paper")
    other = seed.user(conn)
    upload = (
        "INSERT INTO answer_uploads (answer_id,user_id,page_no,storage_key,mime,bytes) "
        "VALUES (:a,:u,1,REPEAT('k',36),'image/png',:b)"
    )
    refused(conn, upload, a=aid, u=other, b=10)
    refused(conn, upload, a=aid, u=uid, b=10485761)
    conn.execute(text(upload), {"a": aid, "u": uid, "b": 10})


def test_user_chat_message_over_4000_characters_is_refused(conn: Connection) -> None:
    """The trigger caps user messages while assistant messages may be longer."""
    uid = seed.user(conn)
    conversation = insert(conn, "chat_conversations", user_id=uid, title="Hi")
    sql = (
        "INSERT INTO chat_messages (conversation_id,user_id,role,content) "
        "VALUES (:c,:u,:r,REPEAT('x',4001))"
    )
    refused(conn, sql, c=conversation, u=uid, r="user")
    conn.execute(text(sql), {"c": conversation, "u": uid, "r": "assistant"})


def test_question_set_kind_cannot_change_once_it_has_questions(conn: Connection) -> None:
    """Changing a set to book_exercise would bypass the question rules."""
    paper = seed.question_set(conn, seed.subject(conn, seed.user(conn)))
    seed.question(conn, paper)
    refused(conn, "UPDATE question_sets SET kind = 'pyq' WHERE id = :s", s=paper)


# --- Misc checks ------------------------------------------------------------------------------


def test_study_session_time_rules(conn: Connection) -> None:
    """Running needs a start and no end; done needs minutes; end follows start."""
    uid = seed.user(conn)
    tid = seed.topic(conn, seed.subject(conn, uid))
    stem = (
        "INSERT INTO study_sessions (user_id,topic_id,status,started_at,ended_at,logged_minutes) "
    )
    refused(conn, stem + "VALUES (:u,:t,'running',NULL,NULL,NULL)", u=uid, t=tid)
    refused(conn, stem + "VALUES (:u,:t,'done','2026-01-01','2026-01-02',NULL)", u=uid, t=tid)
    refused(conn, stem + "VALUES (:u,:t,'done','2026-01-02','2026-01-01',30)", u=uid, t=tid)
    refused(conn, stem + "VALUES (:u,:t,'done','2026-01-01','2026-01-02',961)", u=uid, t=tid)


def test_user_topic_done_needs_completion_time(conn: Connection) -> None:
    """Status done and completed_at move together."""
    tid = seed.topic(conn, seed.subject(conn, seed.user(conn)))
    refused(
        conn,
        "INSERT INTO user_topics (user_id,topic_id,status) VALUES (:u,:t,'done')",
        u=seed.user(conn),
        t=tid,
    )


def test_preferences_defaults_and_ranges(conn: Connection) -> None:
    """Defaults are 3 hours and no AI consent; out-of-range values are refused."""
    uid = seed.user(conn)
    insert(conn, "user_preferences", user_id=uid)
    row = conn.execute(
        text(
            "SELECT hours_per_day, locale, theme, ai_consent_at "
            "FROM user_preferences WHERE user_id=:u"
        ),
        {"u": uid},
    ).one()
    assert tuple(row) == (
        Decimal("3.0"),
        "en",
        "system",
        None,
    )
    refused(conn, "UPDATE user_preferences SET hours_per_day = 17 WHERE user_id = :u", u=uid)
    refused(conn, "UPDATE user_preferences SET study_days = '' WHERE user_id = :u", u=uid)
    refused(conn, "UPDATE user_preferences SET reading_scale = 2 WHERE user_id = :u", u=uid)


def test_rate_limit_and_job_checks(conn: Connection) -> None:
    """per_day must cover per_minute; job progress is 0-100; payload must be JSON."""
    refused(
        conn,
        "INSERT INTO rate_limits (role,feature,per_minute,per_day) VALUES ('student','chat',10,5)",
    )
    refused(conn, "INSERT INTO jobs (type,payload,progress) VALUES ('cleanup','{}',101)")
    refused(conn, "INSERT INTO jobs (type,payload) VALUES ('cleanup','not json')")


def test_seeded_policies_exist(conn: Connection) -> None:
    """The migration seeds the Casbin policies."""
    rows = {
        tuple(r) for r in conn.execute(text("SELECT v0,v1,v2 FROM casbin_rule WHERE ptype='p'"))
    }
    assert ("admin", "access_requests", "manage") in rows
    assert ("student", "catalog", "read") in rows
    assert ("student", "catalog", "write") not in rows
    assert ("admin", "summary", "read") in rows
    assert ("editor", "summary", "read") in rows
    assert ("student", "summary", "read") not in rows
    assert len(rows) == 13


def _access_request(conn: Connection, user_id: int, status: str) -> int:
    """Insert an access request in the given status."""
    decided = {} if status == "pending" else {"decided_by": user_id, "decided_at": "2026-01-01"}
    return insert(
        conn, "access_requests", user_id=user_id, status=status, ip=b"\x7f\x00\x00\x01", **decided
    )


def test_a_user_may_have_many_requests_but_only_one_pending(conn: Connection) -> None:
    """History is kept (rejected and approved rows pile up); a second pending row is refused."""
    uid = seed.user(conn)
    _access_request(conn, uid, "rejected")
    _access_request(conn, uid, "rejected")
    _access_request(conn, uid, "pending")
    refused(
        conn,
        "INSERT INTO access_requests (user_id, status, ip) VALUES (:u, 'pending', 0x7f000001)",
        u=uid,
    )
    other = seed.user(conn)
    _access_request(conn, other, "pending")
