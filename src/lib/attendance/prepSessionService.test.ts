import { describe, expect, it } from "vitest";
import {
  createPrepSessionService,
  type PrepLecture,
  type PrepRepository,
  type PrepSession,
} from "./prepSessionService";

const NOW = new Date("2026-12-29T08:05:00Z");

function makeRepo() {
  const lectures: PrepLecture[] = [
    {
      id: "l1",
      sectionId: "s1",
      startsAt: "2026-12-29T08:00:00Z",
      endsAt: "2026-12-29T10:00:00Z",
      status: "scheduled",
      doctorId: "doc1",
    },
    {
      id: "l2",
      sectionId: "s1",
      startsAt: "2026-12-29T08:00:00Z",
      endsAt: "2026-12-29T10:00:00Z",
      status: "cancelled",
      doctorId: "doc1",
    },
    {
      id: "l3",
      sectionId: "s1",
      startsAt: "2027-01-05T08:00:00Z",
      endsAt: "2027-01-05T10:00:00Z",
      status: "scheduled",
      doctorId: "doc1",
    },
    {
      id: "l4",
      sectionId: "empty",
      startsAt: "2026-12-29T08:00:00Z",
      endsAt: "2026-12-29T10:00:00Z",
      status: "scheduled",
      doctorId: "doc1",
    },
  ];
  const sessions: PrepSession[] = [];
  const changes: string[] = [];
  const repo: PrepRepository = {
    async listLectures() {
      return lectures;
    },
    async listSessions() {
      return sessions.map((s) => ({ ...s }));
    },
    async insertSession(session) {
      sessions.push(session);
    },
    async updateSession(id, patch) {
      const s = sessions.find((x) => x.id === id);
      if (s) Object.assign(s, patch);
    },
    async listEnrolledStudentIds(sectionId) {
      return sectionId === "s1" ? ["st1", "st2", "st3"] : [];
    },
    async listActorRoles(actorId) {
      return actorId === "admin1" ? ["supervisor"] : [];
    },
    async logChange(entry) {
      changes.push(entry.action);
    },
  };
  return { repo, sessions, changes };
}

describe("prepSessionService", () => {
  it("creates a session for a lecture with the expected student list", async () => {
    const { repo, changes } = makeRepo();
    const svc = createPrepSessionService(repo);
    const { session, expectedStudentIds } = await svc.createSession({
      lectureId: "l1",
      actorId: "doc1",
      now: NOW,
    });
    expect(session.status).toBe("open");
    expect(expectedStudentIds).toEqual(["st1", "st2", "st3"]);
    expect(changes).toEqual(["prep_session_created"]);
  });

  it("prevents two simultaneous sessions for the same lecture", async () => {
    const { repo } = makeRepo();
    const svc = createPrepSessionService(repo);
    await svc.createSession({ lectureId: "l1", actorId: "doc1", now: NOW });
    await expect(
      svc.createSession({ lectureId: "l1", actorId: "admin1", now: NOW }),
    ).rejects.toThrow("جلسة مفتوحة أصلًا");
  });

  it("rejects cancelled and future lectures and empty sections", async () => {
    const { repo } = makeRepo();
    const svc = createPrepSessionService(repo);
    await expect(svc.createSession({ lectureId: "l2", actorId: "doc1", now: NOW })).rejects.toThrow(
      "ملغاة",
    );
    await expect(svc.createSession({ lectureId: "l3", actorId: "doc1", now: NOW })).rejects.toThrow(
      "دقيقة معتمدة",
    );
    await expect(
      svc.createSession({ lectureId: "l4", actorId: "doc1", now: NOW }),
    ).rejects.toThrow();
  });

  it("rejects a creator with no authority on the section, allows supervisor", async () => {
    const { repo } = makeRepo();
    const svc = createPrepSessionService(repo);
    await expect(
      svc.createSession({ lectureId: "l1", actorId: "stranger", now: NOW }),
    ).rejects.toThrow("لا صلاحية");
    const { session } = await svc.createSession({
      lectureId: "l1",
      actorId: "admin1",
      now: NOW,
    });
    expect(session.createdBy).toBe("admin1");
  });

  it("auto-closes expired sessions and manual close records actor and reason", async () => {
    const { repo, sessions, changes } = makeRepo();
    const svc = createPrepSessionService(repo);
    const { session } = await svc.createSession({
      lectureId: "l1",
      actorId: "doc1",
      now: NOW,
    });
    const closed = await svc.autoCloseExpiredSessions(new Date("2026-12-29T10:01:00Z"));
    expect(closed).toBe(1);
    expect(sessions[0].status).toBe("closed");
    expect(sessions[0].closeReason).toBe("auto_window_end");
    await expect(svc.closeSession(session.id, "doc1")).rejects.toThrow();
    expect(changes).toEqual(["prep_session_created", "prep_session_closed"]);
  });
});
