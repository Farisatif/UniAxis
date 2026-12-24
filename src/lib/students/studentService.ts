/**
 * خدمات الطلاب — طبقة خدمة بيانات الطلاب الأكاديمية في UniAxis.
 *
 * تدير ملف الطالب الأكاديمي وحالته الدراسية واستعلاماته، بحيث
 * تعتمد عليها خدمات التسجيل والحضور والاختبارات والتقارير في
 * قراءة بيانات طالب صحيحة ومحدثة.
 *
 * القواعد:
 * - الرقم الجامعي معرّف فريد على مستوى الجامعة لا يتكرر ولا يتغير
 *   بعد الإنشاء؛ ولا ملفان أكاديميان لنفس الحساب.
 * - الحالات المعتمدة: منتظم، موقوف، منسحب، متخرج، مفصول.
 * - تغيير الحالة مسجل (التاريخ والسبب والمنفّذ) ويؤثر فورًا:
 *   المنتظم فقط يُسجّل في شعب جديدة.
 * - القسم عبر عضوية user_departments النشطة؛ والاستعلامات مقيدة
 *   بنطاق قسم المستخدم (عزل الأقسام).
 * - لا شاشات هنا؛ التسجيل في الشعب من مهمة الشعب والتسجيل،
 *   وإنشاء حساب الدخول من مهام إدارة المستخدمين.
 */

import crypto from "crypto";
import {
  conflict,
  internalError,
  notFound,
  validationError,
  type ValidationDetail,
} from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";

export type StudentStatus = "active" | "suspended" | "withdrawn" | "graduated" | "expelled";

export const STUDENT_STATUSES: StudentStatus[] = [
  "active",
  "suspended",
  "withdrawn",
  "graduated",
  "expelled",
];

export interface StudentProfile {
  id: string;
  userId: string;
  studentNumber: string;
  academicStatus: StudentStatus;
  academicLevel: number;
  studyType: string;
}

export interface StudentDetails extends StudentProfile {
  fullName: string | null;
  email: string | null;
  department: { id: string; code: string | null; name: string } | null;
  enrollments: Array<{
    sectionId: string;
    courseCode: string | null;
    courseTitle: string | null;
    status: string;
  }>;
}

export interface StudentSearchParams {
  query?: string;
  departmentId?: string;
  academicLevel?: number;
  status?: StudentStatus;
  page?: number;
  pageSize?: number;
  allowedDepartmentIds?: string[] | null;
}

export interface StudentSearchResult {
  items: StudentProfile[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface StudentRepository {
  getUser(userId: string): Promise<{ id: string; status: string } | null>;
  getDepartment(departmentId: string): Promise<{ id: string } | null>;
  getStudentById(id: string): Promise<StudentProfile | null>;
  getStudentByUserId(userId: string): Promise<StudentProfile | null>;
  getStudentByNumber(studentNumber: string): Promise<StudentProfile | null>;
  insertStudent(student: StudentProfile): Promise<void>;
  updateStudent(id: string, patch: Partial<StudentProfile>): Promise<void>;
  listStudents(): Promise<StudentProfile[]>;
  getUserName(userId: string): Promise<{ fullName: string | null; email: string | null }>;
  getActiveDepartmentId(userId: string): Promise<string | null>;
  getDepartmentRef(
    departmentId: string,
  ): Promise<{ id: string; code: string | null; name: string } | null>;
  ensureMembership(userId: string, departmentId: string): Promise<void>;
  listEnrollments(studentId: string): Promise<StudentDetails["enrollments"]>;
  listSectionStudentIds(sectionId: string): Promise<string[]>;
  listCourseStudentIds(courseId: string): Promise<string[]>;
  writeAudit(entry: {
    actorId: string;
    action: string;
    entityId: string;
    changes: Array<{ field: string; oldValue: string | null; newValue: string | null }>;
    reason: string | null;
  }): Promise<void>;
}

function detail(field: string, message: string): ValidationDetail {
  return { field, code: "invalid", message };
}

function requireText(
  value: unknown,
  field: string,
  label: string,
  details: ValidationDetail[],
): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) details.push(detail(field, `${label} مطلوب`));
  return text;
}

export function createStudentService(repo: StudentRepository) {
  async function createStudentProfile(input: {
    userId: string;
    studentNumber: string;
    departmentId: string;
    academicLevel: number;
    studyType?: string;
    actorId: string;
  }): Promise<StudentProfile> {
    const details: ValidationDetail[] = [];
    const userId = requireText(input.userId, "userId", "حساب الطالب", details);
    const studentNumber = requireText(
      input.studentNumber,
      "studentNumber",
      "الرقم الجامعي",
      details,
    );
    const departmentId = requireText(input.departmentId, "departmentId", "القسم", details);
    if (!Number.isInteger(input.academicLevel) || input.academicLevel < 1) {
      details.push(detail("academicLevel", "المستوى الدراسي يجب أن يكون عددًا صحيحًا موجبًا"));
    }
    if (details.length) throw validationError(details, "بيانات الملف الأكاديمي غير صالحة");

    const user = await repo.getUser(userId);
    if (!user) throw notFound("حساب الطالب غير موجود");
    if (user.status === "disabled") {
      throw validationError(
        [detail("userId", "الحساب معطّل")],
        "الحساب معطّل ولا يمكن إنشاء ملف أكاديمي له",
      );
    }
    const department = await repo.getDepartment(departmentId);
    if (!department) throw notFound("القسم غير موجود");

    if (await repo.getStudentByUserId(userId)) {
      throw conflict("لهذا الحساب ملف أكاديمي قائم بالفعل");
    }
    if (await repo.getStudentByNumber(studentNumber)) {
      throw conflict("الرقم الجامعي مستخدم لطالب آخر");
    }

    const student: StudentProfile = {
      id: crypto.randomUUID(),
      userId,
      studentNumber,
      academicStatus: "active",
      academicLevel: input.academicLevel,
      studyType: input.studyType?.trim() || "regular",
    };
    await repo.insertStudent(student);
    await repo.ensureMembership(userId, departmentId);
    await repo.writeAudit({
      actorId: input.actorId,
      action: "student.profile_created",
      entityId: student.id,
      changes: [
        { field: "student_number", oldValue: null, newValue: studentNumber },
        { field: "academic_status", oldValue: null, newValue: "active" },
      ],
      reason: null,
    });
    return student;
  }

  async function updateStudentProfile(
    id: string,
    patch: { academicLevel?: number; studyType?: string },
    actorId: string,
  ): Promise<StudentProfile> {
    const student = await repo.getStudentById(id);
    if (!student) throw notFound("ملف الطالب غير موجود");
    const details: ValidationDetail[] = [];
    if (
      patch.academicLevel !== undefined &&
      (!Number.isInteger(patch.academicLevel) || patch.academicLevel < 1)
    ) {
      details.push(detail("academicLevel", "المستوى الدراسي يجب أن يكون عددًا صحيحًا موجبًا"));
    }
    if (patch.studyType !== undefined && !patch.studyType.trim()) {
      details.push(detail("studyType", "نوع الدراسة لا يكون فارغًا"));
    }
    if (details.length) throw validationError(details, "بيانات التعديل غير صالحة");

    const changes: Array<{ field: string; oldValue: string | null; newValue: string | null }> = [];
    const next: Partial<StudentProfile> = {};
    if (patch.academicLevel !== undefined && patch.academicLevel !== student.academicLevel) {
      changes.push({
        field: "academic_level",
        oldValue: String(student.academicLevel),
        newValue: String(patch.academicLevel),
      });
      next.academicLevel = patch.academicLevel;
    }
    if (patch.studyType !== undefined && patch.studyType.trim() !== student.studyType) {
      changes.push({
        field: "study_type",
        oldValue: student.studyType,
        newValue: patch.studyType.trim(),
      });
      next.studyType = patch.studyType.trim();
    }
    if (changes.length) {
      await repo.updateStudent(id, next);
      await repo.writeAudit({
        actorId,
        action: "student.profile_updated",
        entityId: id,
        changes,
        reason: null,
      });
    }
    return { ...student, ...next };
  }

  async function setStudentStatus(
    id: string,
    status: StudentStatus,
    actorId: string,
    reason?: string,
  ): Promise<StudentProfile> {
    const student = await repo.getStudentById(id);
    if (!student) throw notFound("ملف الطالب غير موجود");
    if (!STUDENT_STATUSES.includes(status)) {
      throw validationError([detail("status", "حالة غير معروفة")], "حالة أكاديمية غير معتمدة");
    }
    if ((status === "withdrawn" || status === "expelled") && !reason?.trim()) {
      throw validationError(
        [detail("reason", "السبب مطلوب")],
        "سبب تغيير الحالة مطلوب عند الانسحاب أو الفصل",
      );
    }
    if (status === student.academicStatus) return student;
    await repo.updateStudent(id, { academicStatus: status });
    await repo.writeAudit({
      actorId,
      action: "student.status_changed",
      entityId: id,
      changes: [{ field: "academic_status", oldValue: student.academicStatus, newValue: status }],
      reason: reason?.trim() || null,
    });
    return { ...student, academicStatus: status };
  }

  async function canEnroll(id: string): Promise<{ allowed: boolean; status: StudentStatus }> {
    const student = await repo.getStudentById(id);
    if (!student) throw notFound("ملف الطالب غير موجود");
    return { allowed: student.academicStatus === "active", status: student.academicStatus };
  }

  async function getStudent(
    id: string,
    allowedDepartmentIds?: string[] | null,
  ): Promise<StudentDetails> {
    const student = await repo.getStudentById(id);
    if (!student) throw notFound("ملف الطالب غير موجود");
    const departmentId = await repo.getActiveDepartmentId(student.userId);
    if (
      allowedDepartmentIds != null &&
      (!departmentId || !allowedDepartmentIds.includes(departmentId))
    ) {
      throw notFound("ملف الطالب غير موجود");
    }
    const name = await repo.getUserName(student.userId);
    const department = departmentId ? await repo.getDepartmentRef(departmentId) : null;
    const enrollments = await repo.listEnrollments(id);
    return { ...student, ...name, department, enrollments };
  }

  async function searchStudents(params: StudentSearchParams): Promise<StudentSearchResult> {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    let items = await repo.listStudents();

    if (params.allowedDepartmentIds != null) {
      const allowed = params.allowedDepartmentIds;
      const kept: StudentProfile[] = [];
      for (const student of items) {
        const departmentId = await repo.getActiveDepartmentId(student.userId);
        if (departmentId && allowed.includes(departmentId)) kept.push(student);
      }
      items = kept;
    }
    if (params.departmentId) {
      const kept: StudentProfile[] = [];
      for (const student of items) {
        if ((await repo.getActiveDepartmentId(student.userId)) === params.departmentId)
          kept.push(student);
      }
      items = kept;
    }
    if (params.academicLevel !== undefined) {
      items = items.filter((s) => s.academicLevel === params.academicLevel);
    }
    if (params.status) {
      items = items.filter((s) => s.academicStatus === params.status);
    }
    if (params.query?.trim()) {
      const q = params.query.trim().toLowerCase();
      const kept: StudentProfile[] = [];
      for (const student of items) {
        if (student.studentNumber.toLowerCase().includes(q)) {
          kept.push(student);
          continue;
        }
        const { fullName } = await repo.getUserName(student.userId);
        if (fullName && fullName.toLowerCase().includes(q)) kept.push(student);
      }
      items = kept;
    }

    items.sort((a, b) => a.studentNumber.localeCompare(b.studentNumber));
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const start = (page - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), total, page, pageSize, totalPages };
  }

  async function listSectionStudents(
    sectionId: string,
    sortBy: "name" | "number" = "name",
  ): Promise<StudentProfile[]> {
    const ids = await repo.listSectionStudentIds(sectionId);
    const students: StudentProfile[] = [];
    for (const id of ids) {
      const student = await repo.getStudentById(id);
      if (student) students.push(student);
    }
    return sortStudents(students, sortBy);
  }

  async function listCourseStudents(
    courseId: string,
    sortBy: "name" | "number" = "name",
  ): Promise<StudentProfile[]> {
    const ids = await repo.listCourseStudentIds(courseId);
    const students: StudentProfile[] = [];
    for (const id of ids) {
      const student = await repo.getStudentById(id);
      if (student) students.push(student);
    }
    return sortStudents(students, sortBy);
  }

  async function sortStudents(students: StudentProfile[], sortBy: "name" | "number") {
    if (sortBy === "number") {
      return students.sort((a, b) => a.studentNumber.localeCompare(b.studentNumber));
    }
    const names = new Map<string, string>();
    for (const student of students) {
      names.set(student.id, (await repo.getUserName(student.userId)).fullName ?? "");
    }
    return students.sort((a, b) => (names.get(a.id) ?? "").localeCompare(names.get(b.id) ?? ""));
  }

  return {
    createStudentProfile,
    updateStudentProfile,
    setStudentStatus,
    canEnroll,
    getStudent,
    searchStudents,
    listSectionStudents,
    listCourseStudents,
  };
}

// ---------------------------------------------------------------------------
// مستودع Supabase الافتراضي
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

function toStudent(row: Row): StudentProfile {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    studentNumber: String(row.student_number),
    academicStatus: row.academic_status as StudentStatus,
    academicLevel: Number(row.academic_level ?? 1),
    studyType: String(row.study_type ?? "regular"),
  };
}

export function createSupabaseStudentRepository(): StudentRepository {
  const db = getAdminClient();
  if (!db) throw internalError("عميل قاعدة البيانات غير متاح");

  async function one(table: string, column: string, value: string): Promise<Row | null> {
    const { data, error } = await db.from(table).select("*").eq(column, value).maybeSingle();
    if (error) throw internalError(error.message);
    return (data as Row | null) ?? null;
  }

  return {
    async getUser(userId) {
      const row = await one("users", "id", userId);
      return row ? { id: String(row.id), status: String(row.status) } : null;
    },
    async getDepartment(departmentId) {
      const row = await one("academic_departments", "id", departmentId);
      return row ? { id: String(row.id) } : null;
    },
    async getStudentById(id) {
      const row = await one("students", "id", id);
      return row ? toStudent(row) : null;
    },
    async getStudentByUserId(userId) {
      const row = await one("students", "user_id", userId);
      return row ? toStudent(row) : null;
    },
    async getStudentByNumber(studentNumber) {
      const row = await one("students", "student_number", studentNumber);
      return row ? toStudent(row) : null;
    },
    async insertStudent(student) {
      const { error } = await db.from("students").insert({
        id: student.id,
        user_id: student.userId,
        student_number: student.studentNumber,
        academic_status: student.academicStatus,
        academic_level: student.academicLevel,
        study_type: student.studyType,
      });
      if (error) throw internalError(error.message);
    },
    async updateStudent(id, patch) {
      const row: Row = {};
      if (patch.academicStatus !== undefined) row.academic_status = patch.academicStatus;
      if (patch.academicLevel !== undefined) row.academic_level = patch.academicLevel;
      if (patch.studyType !== undefined) row.study_type = patch.studyType;
      const { error } = await db.from("students").update(row).eq("id", id);
      if (error) throw internalError(error.message);
    },
    async listStudents() {
      const { data, error } = await db.from("students").select("*");
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map(toStudent);
    },
    async getUserName(userId) {
      const row = await one("users", "id", userId);
      return {
        fullName: row?.full_name ? String(row.full_name) : null,
        email: row?.email ? String(row.email) : null,
      };
    },
    async getActiveDepartmentId(userId) {
      const { data, error } = await db
        .from("user_departments")
        .select("department_id")
        .eq("user_id", userId)
        .eq("membership_status", "active")
        .maybeSingle();
      if (error) throw internalError(error.message);
      return data ? String((data as Row).department_id) : null;
    },
    async getDepartmentRef(departmentId) {
      const row = await one("academic_departments", "id", departmentId);
      return row
        ? { id: String(row.id), code: row.code ? String(row.code) : null, name: String(row.name) }
        : null;
    },
    async ensureMembership(userId, departmentId) {
      const { data, error } = await db
        .from("user_departments")
        .select("user_id")
        .eq("user_id", userId)
        .eq("department_id", departmentId)
        .maybeSingle();
      if (error) throw internalError(error.message);
      if (data) return;
      const { error: insertError } = await db.from("user_departments").insert({
        user_id: userId,
        department_id: departmentId,
        membership_status: "active",
      });
      if (insertError) throw internalError(insertError.message);
    },
    async listEnrollments(studentId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("section_id, status, course_sections(course_id, courses(course_code, title))")
        .eq("student_id", studentId);
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map((row) => {
        const section = row.course_sections as Row | null;
        const course = (section?.courses as Row | null) ?? null;
        return {
          sectionId: String(row.section_id),
          courseCode: course?.course_code ? String(course.course_code) : null,
          courseTitle: course?.title ? String(course.title) : null,
          status: String(row.status),
        };
      });
    },
    async listSectionStudentIds(sectionId) {
      const { data, error } = await db
        .from("student_enrollments")
        .select("student_id")
        .eq("section_id", sectionId)
        .eq("status", "enrolled");
      if (error) throw internalError(error.message);
      return ((data as Row[]) ?? []).map((row) => String(row.student_id));
    },
    async listCourseStudentIds(courseId) {
      const { data: sections, error } = await db
        .from("course_sections")
        .select("id")
        .eq("course_id", courseId);
      if (error) throw internalError(error.message);
      const ids = ((sections as Row[]) ?? []).map((row) => String(row.id));
      if (!ids.length) return [];
      const { data, error: enrollError } = await db
        .from("student_enrollments")
        .select("student_id")
        .in("section_id", ids)
        .eq("status", "enrolled");
      if (enrollError) throw internalError(enrollError.message);
      return [
        ...new Set(
          ((enrollError ? [] : (data as Row[])) ?? []).map((row) => String(row.student_id)),
        ),
      ];
    },
    async writeAudit(entry) {
      const logId = crypto.randomUUID();
      const { error } = await db.from("audit_logs").insert({
        id: logId,
        actor_id: entry.actorId,
        action: entry.action,
        entity_type: "student",
        entity_id: entry.entityId,
        occurred_at: new Date().toISOString(),
        result: "success",
      });
      if (error) throw internalError(error.message);
      const changes = entry.reason
        ? [...entry.changes, { field: "reason", oldValue: null, newValue: entry.reason }]
        : entry.changes;
      if (changes.length) {
        const { error: changeError } = await db.from("audit_changes").insert(
          changes.map((change) => ({
            id: crypto.randomUUID(),
            audit_log_id: logId,
            field_name: change.field,
            old_value: change.oldValue,
            new_value: change.newValue,
          })),
        );
        if (changeError) throw internalError(changeError.message);
      }
    },
  };
}

export const studentService = () => createStudentService(createSupabaseStudentRepository());
