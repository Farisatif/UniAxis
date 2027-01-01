/**
 * خدمات الاختبارات — إنشاء الاختبار وربطه بمقرره وشعبه،
 * وجدولته زمنيًا ومكانيًا مع كشف تعارض الطالب والقاعة،
 * ودورة حالاته (مسودة، مجدول، معتمد، منفذ، ملغي)،
 * واستعلامات جداول الطالب والمقرر والقسم.
 */
import crypto from "crypto";
import { conflict, forbidden, notFound, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type ExamType = "midterm" | "final" | "quiz" | "practical";
export type ExamStatus =
  "draft" | "scheduled" | "approved" | "in_progress" | "completed" | "cancelled";

export interface Exam {
  id: string;
  courseId: string;
  termId: string | null;
  sectionIds: string[];
  examType: ExamType;
  totalGrade: number;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  roomIds: string[];
  status: ExamStatus;
  createdBy: string;
  cancelReason: string | null;
  cancelledBy: string | null;
  specialRequirements: string | null;
}

export interface ExamRepository {
  listExams(): Promise<Exam[]>;
  insertExam(exam: Exam): Promise<void>;
  updateExam(id: string, patch: Partial<Exam>): Promise<void>;
  /** طلاب الشعب (للكشف عبر التسجيلات الفعلية). */
  listSectionStudentIds(sectionIds: string[]): Promise<string[]>;
  /** مقررات قسم. */
  listDepartmentCourseIds(departmentId: string): Promise<string[]>;
  /** فترة اختبارات الفصل إن وُجدت حقولها. */
  getTermExamPeriod(termId: string): Promise<{ startsAt: string; endsAt: string } | null>;
  /** طالب → مقرراته المسجلة (course ids). */
  listStudentCourseIds(studentId: string): Promise<string[]>;
  /** عدد طلاب الشعب المشمولة. */
  countSectionStudents(sectionIds: string[]): Promise<number>;
  /** سعات القاعات المسندة. */
  listRoomCapacities(roomIds: string[]): Promise<number[]>;
  /** التزامات القاعة الأخرى (محاضرات وحجوزات) في فترة. */
  listRoomCommitments(
    roomId: string,
  ): Promise<Array<{ startsAt: string; endsAt: string; source: string }>>;
  logChange(entry: {
    action: string;
    examId: string;
    actorId: string;
    detail: string;
  }): Promise<void>;
}

const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  new Date(aStart).getTime() < new Date(bEnd).getTime() &&
  new Date(bStart).getTime() < new Date(aEnd).getTime();

const ACTIVE: ExamStatus[] = ["scheduled", "approved", "in_progress"];

export function createExamService(repo: ExamRepository) {
  async function assertNoConflicts(candidate: Exam, excludeId?: string) {
    const exams = (await repo.listExams()).filter(
      (e) => e.id !== excludeId && ACTIVE.includes(e.status),
    );
    // تعارض الطالب: مقرران مختلفان في الوقت نفسه يصيبان
    // الطالب المسجل فيهما معًا؛ يُرفض أي تداخل بين
    // اختبارين نشطين لمقررين مختلفين في الفصل نفسه ما لم
    // يثبت عدم اشتراك طالب، والأحوط الرفض عند الاشتراك.
    for (const other of exams) {
      if (!overlaps(candidate.startsAt, candidate.endsAt, other.startsAt, other.endsAt)) {
        continue;
      }
      const [candidateStudents, otherStudents] = await Promise.all([
        repo.listSectionStudentIds(candidate.sectionIds),
        repo.listSectionStudentIds(other.sectionIds),
      ]);
      const sharedStudent = candidateStudents.some((st) => otherStudents.includes(st));
      if (sharedStudent) {
        throw conflict("تعارض طالب: طالب مسجل في شعبتين لديهما اختباران في الوقت نفسه");
      }
      const sharedRoom = candidate.roomIds.some((r) => other.roomIds.includes(r));
      if (sharedRoom) {
        throw conflict("تعارض قاعة: القاعة المسندة مشغولة باختبار آخر في الوقت نفسه");
      }
    }
    for (const roomId of candidate.roomIds) {
      const busy = (await repo.listRoomCommitments(roomId)).find((c) =>
        overlaps(candidate.startsAt, candidate.endsAt, c.startsAt, c.endsAt),
      );
      if (busy) {
        throw conflict(`تعارض قاعة: القاعة مشغولة (${busy.source}) في وقت الاختبار`);
      }
    }
  }

  async function capacityWarning(exam: Exam): Promise<string | null> {
    if (!exam.roomIds.length) return null;
    const [students, capacities] = await Promise.all([
      repo.countSectionStudents(exam.sectionIds),
      repo.listRoomCapacities(exam.roomIds),
    ]);
    const total = capacities.reduce((a, b) => a + b, 0);
    return total < students
      ? `تنبيه مبكر: سعة القاعات ${total} أقل من عدد طلاب الشعب المشمولة ${students}`
      : null;
  }

  async function createExam(input: {
    courseId: string;
    termId?: string | null;
    sectionIds: string[];
    examType: ExamType;
    totalGrade: number;
    durationMinutes: number;
    startsAt: string;
    roomIds?: string[];
    actorId: string;
    approvedDuplicate?: boolean;
    asDraft?: boolean;
    specialRequirements?: string | null;
  }): Promise<{ exam: Exam; warning: string | null }> {
    if (!input.sectionIds.length) {
      throw validationError(
        [{ field: "sectionIds", code: "required", message: "اربط الاختبار بشعبة واحدة على الأقل" }],
        "شعب الاختبار مطلوبة",
      );
    }
    if (input.durationMinutes <= 0 || input.totalGrade <= 0) {
      throw validationError(
        [{ field: "durationMinutes", code: "invalid", message: "المدة والدرجة موجبتان" }],
        "بيانات اختبار غير صالحة",
      );
    }
    const duplicate = (await repo.listExams()).find(
      (e) =>
        e.courseId === input.courseId &&
        e.termId === (input.termId ?? null) &&
        e.examType === input.examType &&
        e.status !== "cancelled",
    );
    if (duplicate && !input.approvedDuplicate) {
      throw conflict("يوجد اختبار من نفس النوع لنفس المقرر والفصل؛ إنشاء آخر يحتاج اعتمادًا");
    }
    const endsAt = new Date(
      new Date(input.startsAt).getTime() + input.durationMinutes * 60_000,
    ).toISOString();
    const exam: Exam = {
      id: crypto.randomUUID(),
      courseId: input.courseId,
      termId: input.termId ?? null,
      sectionIds: input.sectionIds,
      examType: input.examType,
      totalGrade: input.totalGrade,
      durationMinutes: input.durationMinutes,
      startsAt: input.startsAt,
      endsAt,
      roomIds: input.roomIds ?? [],
      status: input.asDraft ? "draft" : "scheduled",
      createdBy: input.actorId,
      cancelReason: null,
      cancelledBy: null,
      specialRequirements: input.specialRequirements ?? null,
    };
    if (exam.termId) {
      const period = await repo.getTermExamPeriod(exam.termId);
      if (period && (exam.startsAt < period.startsAt || exam.endsAt > period.endsAt)) {
        throw conflict("الاختبار خارج فترة اختبارات الفصل المعتمدة");
      }
    }
    await assertNoConflicts(exam);
    await repo.insertExam(exam);
    await repo.logChange({
      action: "exam_created",
      examId: exam.id,
      actorId: input.actorId,
      detail: `إنشاء اختبار ${input.examType} لمقرر ${input.courseId}`,
    });
    return { exam, warning: await capacityWarning(exam) };
  }

  async function getExam(id: string): Promise<Exam> {
    const exam = (await repo.listExams()).find((e) => e.id === id);
    if (!exam) throw notFound("الاختبار غير موجود");
    return exam;
  }

  async function rescheduleExam(
    id: string,
    startsAt: string,
    actorId: string,
    approvedChange = false,
  ): Promise<Exam> {
    const exam = await getExam(id);
    if ((exam.status === "approved" || exam.status === "completed") && !approvedChange) {
      throw forbidden("الاختبار المعتمد أو المنفذ لا يُعدَّل إلا بمسار اعتماد موثق");
    }
    if (exam.status === "cancelled") throw conflict("الاختبار ملغي");
    const next: Exam = {
      ...exam,
      startsAt,
      endsAt: new Date(new Date(startsAt).getTime() + exam.durationMinutes * 60_000).toISOString(),
    };
    await assertNoConflicts(next, id);
    await repo.updateExam(id, { startsAt: next.startsAt, endsAt: next.endsAt });
    await repo.logChange({
      action: "exam_rescheduled",
      examId: id,
      actorId,
      detail: `تعديل موعد الاختبار إلى ${startsAt}`,
    });
    return next;
  }

  async function approveExam(id: string, actorId: string): Promise<Exam> {
    const exam = await getExam(id);
    if (exam.status !== "scheduled" && exam.status !== "draft") {
      throw conflict("الاعتماد للمجدول أو المسودة فقط");
    }
    await repo.updateExam(id, { status: "approved" });
    await repo.logChange({
      action: "exam_approved",
      examId: id,
      actorId,
      detail: "اعتماد جدول الاختبار",
    });
    return { ...exam, status: "approved" };
  }

  async function cancelExam(id: string, actorId: string, reason: string): Promise<Exam> {
    if (!reason?.trim()) {
      throw validationError(
        [{ field: "reason", code: "required", message: "سبب الإلغاء مطلوب" }],
        "سبب الإلغاء مطلوب",
      );
    }
    const exam = await getExam(id);
    if (exam.status === "completed") throw conflict("لا يُلغى اختبار منفذ");
    await repo.updateExam(id, {
      status: "cancelled",
      cancelReason: reason.trim(),
      cancelledBy: actorId,
    });
    await repo.logChange({
      action: "exam_cancelled",
      examId: id,
      actorId,
      detail: `إلغاء الاختبار: ${reason.trim()}`,
    });
    return { ...exam, status: "cancelled", cancelReason: reason.trim(), cancelledBy: actorId };
  }

  async function listStudentExams(studentId: string): Promise<Exam[]> {
    const courseIds = await repo.listStudentCourseIds(studentId);
    return (await repo.listExams())
      .filter((e) => courseIds.includes(e.courseId) && e.status !== "cancelled")
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  async function completeExam(id: string, actorId: string): Promise<Exam> {
    const exam = await getExam(id);
    if (exam.status !== "approved" && exam.status !== "in_progress") {
      throw conflict("الانتقال للمنفذ من المعتمد أو الجاري فقط");
    }
    await repo.updateExam(id, { status: "completed" });
    await repo.logChange({
      action: "exam_completed",
      examId: id,
      actorId,
      detail: "تنفيذ الاختبار",
    });
    return { ...exam, status: "completed" };
  }

  async function listExams(
    filter: {
      departmentId?: string;
      courseId?: string;
      termId?: string;
      examType?: ExamType;
      status?: ExamStatus;
      from?: string;
      to?: string;
    } = {},
  ): Promise<Exam[]> {
    const departmentCourses = filter.departmentId
      ? await repo.listDepartmentCourseIds(filter.departmentId)
      : null;
    return (await repo.listExams())
      .filter((e) => !departmentCourses || departmentCourses.includes(e.courseId))
      .filter((e) => !filter.courseId || e.courseId === filter.courseId)
      .filter((e) => !filter.termId || e.termId === filter.termId)
      .filter((e) => !filter.examType || e.examType === filter.examType)
      .filter((e) => !filter.status || e.status === filter.status)
      .filter((e) => !filter.from || e.startsAt >= filter.from)
      .filter((e) => !filter.to || e.startsAt <= filter.to)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  return {
    createExam,
    rescheduleExam,
    approveExam,
    completeExam,
    cancelExam,
    listStudentExams,
    listExams,
  };
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export function createSupabaseExamRepository(): ExamRepository {
  const db = getAdminClient();
  if (!db) throw new Error("عميل قاعدة البيانات غير متاح");
  async function loadExams(): Promise<Exam[]> {
    const [exams, sections, rooms] = await Promise.all([
      db.from("exams").select("*"),
      db.from("exam_sections").select("*"),
      db.from("exam_room_assignments").select("*"),
    ]);
    if (exams.error) throw new Error(exams.error.message);
    const sectionMap = new Map<string, string[]>();
    for (const r of (sections.data as Row[]) ?? []) {
      const list = sectionMap.get(String(r.exam_id)) ?? [];
      list.push(String(r.section_id));
      sectionMap.set(String(r.exam_id), list);
    }
    const roomMap = new Map<string, string[]>();
    for (const r of (rooms.data as Row[]) ?? []) {
      if (r.status === "cancelled") continue;
      const list = roomMap.get(String(r.exam_id)) ?? [];
      list.push(String(r.room_id));
      roomMap.set(String(r.exam_id), list);
    }
    return ((exams.data as Row[]) ?? []).map((r) => ({
      id: String(r.id),
      courseId: String(r.course_id ?? ""),
      termId: str(r.term_id),
      sectionIds: sectionMap.get(String(r.id)) ?? (r.section_id ? [String(r.section_id)] : []),
      examType: (str(r.exam_type) ?? "final") as ExamType,
      totalGrade: Number(r.total_grade ?? 0),
      durationMinutes: Number(r.duration_minutes ?? 0),
      startsAt: String(r.starts_at),
      endsAt: String(r.ends_at),
      roomIds: roomMap.get(String(r.id)) ?? [],
      status: (str(r.status) ?? "draft") as ExamStatus,
      createdBy: String(r.created_by ?? ""),
      cancelReason: str(r.cancel_reason),
      cancelledBy: str(r.cancelled_by),
      specialRequirements: str(r.special_requirements),
    }));
  }
  return {
    listExams: loadExams,
    async insertExam(exam) {
      const { error } = await db.from("exams").insert({
        id: exam.id,
        section_id: exam.sectionIds[0],
        course_id: exam.courseId,
        term_id: exam.termId,
        exam_type: exam.examType,
        total_grade: exam.totalGrade,
        duration_minutes: exam.durationMinutes,
        starts_at: exam.startsAt,
        ends_at: exam.endsAt,
        status: exam.status,
        created_by: exam.createdBy,
        special_requirements: exam.specialRequirements,
      });
      if (error) throw new Error(error.message);
      for (const sectionId of exam.sectionIds) {
        const { error: linkError } = await db
          .from("exam_sections")
          .insert({ exam_id: exam.id, section_id: sectionId });
        if (linkError) throw new Error(linkError.message);
      }
      for (const roomId of exam.roomIds) {
        const { error: roomError } = await db.from("exam_room_assignments").insert({
          id: crypto.randomUUID(),
          exam_id: exam.id,
          room_id: roomId,
          status: "assigned",
        });
        if (roomError) throw new Error(roomError.message);
      }
    },
    async updateExam(id, patch) {
      const row: Row = {};
      if (patch.startsAt !== undefined) row.starts_at = patch.startsAt;
      if (patch.endsAt !== undefined) row.ends_at = patch.endsAt;
      if (patch.status !== undefined) {
        row.status = patch.status;
      }
      if (patch.cancelReason !== undefined) row.cancel_reason = patch.cancelReason;
      if (patch.cancelledBy !== undefined) row.cancelled_by = patch.cancelledBy;
      const { error } = await db.from("exams").update(row).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async listSectionStudentIds(sectionIds) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("student_id")
        .in("section_id", sectionIds)
        .eq("status", "enrolled");
      if (error) throw new Error(error.message);
      return [...new Set(((data as Row[]) ?? []).map((r) => String(r.student_id)))];
    },
    async listDepartmentCourseIds(departmentId) {
      const { data, error } = await db
        .from("courses")
        .select("id")
        .eq("department_id", departmentId);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => String(r.id));
    },
    async getTermExamPeriod(termId) {
      const { data, error } = await db
        .from("academic_terms")
        .select("*")
        .eq("id", termId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const row = data as Row | null;
      const startsAt = row?.exam_period_starts_at ?? row?.exams_start_at;
      const endsAt = row?.exam_period_ends_at ?? row?.exams_end_at;
      if (!startsAt || !endsAt) return null;
      return { startsAt: String(startsAt), endsAt: String(endsAt) };
    },
    async listStudentCourseIds(studentId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("section_id")
        .eq("student_id", studentId)
        .eq("status", "enrolled");
      if (error) throw new Error(error.message);
      const sectionIds = ((data as Row[]) ?? []).map((r) => String(r.section_id));
      if (!sectionIds.length) return [];
      const { data: sections, error: sectionError } = await db
        .from("course_sections")
        .select("course_id")
        .in("id", sectionIds);
      if (sectionError) throw new Error(sectionError.message);
      return [...new Set(((sections as Row[]) ?? []).map((r) => String(r.course_id)))];
    },
    async countSectionStudents(sectionIds) {
      const { count, error } = await db
        .from("student_enrollments")
        .select("id", { count: "exact", head: true })
        .in("section_id", sectionIds)
        .eq("status", "enrolled");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async listRoomCapacities(roomIds) {
      const { data, error } = await db.from("rooms").select("capacity").in("id", roomIds);
      if (error) throw new Error(error.message);
      return ((data as Row[]) ?? []).map((r) => Number(r.capacity ?? 0));
    },
    async listRoomCommitments(roomId) {
      const [lectures, bookings] = await Promise.all([
        db.from("lectures").select("starts_at,ends_at,status").eq("room_id", roomId),
        db.from("room_bookings").select("starts_at,ends_at,status").eq("room_id", roomId),
      ]);
      if (lectures.error) throw new Error(lectures.error.message);
      if (bookings.error) throw new Error(bookings.error.message);
      return [
        ...((lectures.data as Row[]) ?? [])
          .filter((r) => r.status !== "cancelled")
          .map((r) => ({
            startsAt: String(r.starts_at),
            endsAt: String(r.ends_at),
            source: "lecture",
          })),
        ...((bookings.data as Row[]) ?? [])
          .filter((r) => ["confirmed", "pending"].includes(String(r.status)))
          .map((r) => ({
            startsAt: String(r.starts_at),
            endsAt: String(r.ends_at),
            source: "booking",
          })),
      ];
    },
    async logChange(entry) {
      const auditId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: auditId,
        action: entry.action,
        entity_type: "exam",
        entity_id: entry.examId,
        actor_id: entry.actorId,
        result: "success",
      });
      if (error) throw new Error(error.message);
      const { error: changeError } = await db.from("audit_changes").insert({
        id: crypto.randomUUID(),
        audit_log_id: auditId,
        field_name: "exam",
        old_value: null,
        new_value: entry.detail,
      });
      if (changeError) throw new Error(changeError.message);
    },
  };
}

export const examService = () => createExamService(createSupabaseExamRepository());
