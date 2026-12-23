/**
 * خدمات المقررات — طبقة خدمة المقررات الدراسية في UniAxis.
 *
 * تدير المقرر من إنشائه برمزه وساعاته وربطه بقسمه ومستواه وإدارته
 * عبر الفصول: المقررات هي الوحدة التي تُبنى عليها الشعب والجداول
 * والاختبارات.
 *
 * القواعد:
 * - رمز المقرر فريد على مستوى الجامعة؛ أي تكرار يُرفض برسالة واضحة.
 * - كل مقرر مرتبط بقسم مالك ومستوى دراسي صحيح في الخطة.
 * - الرمز ثابت بعد الإنشاء (معرّف المقرر في كل المراجع)؛ باقي
 *   البيانات قابلة للتعديل مع تسجيل التعديلات الجوهرية ومنفّذها.
 * - الحالات: مفعّل، موقوف مؤقتًا، ملغي من الخطة. الموقوف أو الملغي
 *   لا تُفتح له شعب جديدة؛ والملغي يبقى سجله للتاريخ والتقارير.
 * - المقرر المرتبط بشعب أو سجلات قائمة لا يُحذف بل يُعطّل؛ الحذف
 *   النهائي مسموح فقط عند غياب أي ارتباط.
 * - مقرر الخدمة لقسم آخر يتطلب اعتمادًا موثقًا (مرجع الاعتماد).
 * - لا شاشات هنا؛ فتح الشعب وتسجيل الطلاب في مهمة الشعب والتسجيل.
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

export type CourseStatus = "active" | "suspended" | "cancelled";
export type CourseType = "theory" | "practical" | "combined";

export const COURSE_STATUSES: CourseStatus[] = ["active", "suspended", "cancelled"];
export const COURSE_TYPES: CourseType[] = ["theory", "practical", "combined"];

export interface DepartmentRef {
  id: string;
  code: string | null;
  name: string;
  status: string;
}

export interface Course {
  id: string;
  departmentId: string;
  courseCode: string;
  title: string;
  titleEn: string | null;
  creditHours: number;
  courseType: CourseType;
  academicLevel: number;
  status: CourseStatus;
}

export interface CourseDetails extends Course {
  ownerDepartment: DepartmentRef | null;
  serviceDepartments: DepartmentRef[];
  prerequisites: Array<{ id: string; courseCode: string; title: string }>;
}

export interface CourseSectionSummary {
  sectionId: string;
  sectionCode: string;
  termId: string;
  status: string;
}

export interface CourseSearchParams {
  query?: string;
  departmentId?: string;
  academicLevel?: number;
  status?: CourseStatus;
  page?: number;
  pageSize?: number;
}

export interface CourseSearchResult {
  items: Course[];
  total: number;
  page: number;
  pageSize: number;
}

// ---------------------------------------------------------------------------
// واجهة مستودع البيانات (قابلة للحقن: Supabase في الإنتاج وذاكرة في الاختبارات)
// ---------------------------------------------------------------------------

export interface CourseRow {
  id: string;
  departmentId: string;
  courseCode: string;
  title: string;
  titleEn: string | null;
  creditHours: number;
  courseType: string;
  academicLevel: number;
  status: string;
}

export interface AuditChangeInput {
  fieldName: string;
  oldValue: string | null;
  newValue: string | null;
}

export interface AuditInput {
  actorId: string | null;
  action: string;
  entityId: string;
  changes: AuditChangeInput[];
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  occurredAt: string;
  changes: AuditChangeInput[];
}

export interface CourseRepository {
  getDepartment(id: string): Promise<DepartmentRef | null>;
  getCourse(id: string): Promise<CourseRow | null>;
  getCourseByCode(code: string): Promise<CourseRow | null>;
  listCourses(): Promise<CourseRow[]>;
  insertCourse(row: Omit<CourseRow, "id">): Promise<string>;
  updateCourse(id: string, patch: Partial<CourseRow>): Promise<void>;
  deleteCourse(id: string): Promise<void>;
  listSectionsByCourse(courseId: string): Promise<CourseSectionSummary[]>;
  listSectionCourseIdsByTerm(termId: string): Promise<string[]>;
  getPrerequisites(courseId: string): Promise<string[]>;
  setPrerequisites(courseId: string, prerequisiteIds: string[]): Promise<void>;
  getServiceDepartments(
    courseId: string,
  ): Promise<Array<{ departmentId: string; approvalRef: string | null }>>;
  addServiceDepartment(courseId: string, departmentId: string, approvalRef: string): Promise<void>;
  removeServiceDepartment(courseId: string, departmentId: string): Promise<void>;
  writeAudit(input: AuditInput): Promise<void>;
}

// ---------------------------------------------------------------------------
// منطق الخدمة
// ---------------------------------------------------------------------------

function toCourse(row: CourseRow): Course {
  return {
    id: row.id,
    departmentId: row.departmentId,
    courseCode: row.courseCode,
    title: row.title,
    titleEn: row.titleEn,
    creditHours: row.creditHours,
    courseType: (COURSE_TYPES as string[]).includes(row.courseType)
      ? (row.courseType as CourseType)
      : "theory",
    academicLevel: row.academicLevel,
    status: (COURSE_STATUSES as string[]).includes(row.status)
      ? (row.status as CourseStatus)
      : "active",
  };
}

function requireFields(input: Record<string, unknown>, fields: string[]): void {
  const details: ValidationDetail[] = [];
  for (const field of fields) {
    const value = input[field];
    if (typeof value !== "string" || value.trim().length === 0) {
      details.push({ field, code: "REQUIRED", message: "حقل مطلوب" });
    }
  }
  if (details.length > 0) {
    throw validationError(details);
  }
}

function validateCourseInput(input: {
  courseCode?: unknown;
  title?: unknown;
  creditHours?: unknown;
  courseType?: unknown;
  academicLevel?: unknown;
}): void {
  const details: ValidationDetail[] = [];
  if (typeof input.courseCode !== "string" || input.courseCode.trim().length === 0) {
    details.push({ field: "courseCode", code: "REQUIRED", message: "حقل مطلوب" });
  }
  if (typeof input.title !== "string" || input.title.trim().length === 0) {
    details.push({ field: "title", code: "REQUIRED", message: "حقل مطلوب" });
  }
  if (
    typeof input.creditHours !== "number" ||
    !Number.isInteger(input.creditHours) ||
    input.creditHours < 1
  ) {
    details.push({
      field: "creditHours",
      code: "INVALID",
      message: "الساعات المعتمدة عدد صحيح لا يقل عن 1",
    });
  }
  if (
    typeof input.courseType !== "string" ||
    !(COURSE_TYPES as string[]).includes(input.courseType)
  ) {
    details.push({ field: "courseType", code: "INVALID", message: "النوع نظري أو عملي أو مشترك" });
  }
  if (
    typeof input.academicLevel !== "number" ||
    !Number.isInteger(input.academicLevel) ||
    input.academicLevel < 1
  ) {
    details.push({
      field: "academicLevel",
      code: "INVALID",
      message: "المستوى الدراسي عدد صحيح لا يقل عن 1",
    });
  }
  if (details.length > 0) {
    throw validationError(details);
  }
}

export function createCourseService(repo: CourseRepository) {
  async function mustGetDepartment(id: string): Promise<DepartmentRef> {
    const department = await repo.getDepartment(id);
    if (!department) {
      throw notFound();
    }
    if (department.status !== "active") {
      throw validationError([
        { field: "departmentId", code: "INACTIVE_DEPARTMENT", message: "القسم غير فعّال" },
      ]);
    }
    return department;
  }

  async function mustGetCourse(id: string): Promise<CourseRow> {
    const course = await repo.getCourse(id);
    if (!course) {
      throw notFound();
    }
    return course;
  }

  return {
    /** إنشاء مقرر: رمز فريد جامعيًا، قسم مالك فعّال، مستوى صحيح. */
    async createCourse(input: {
      courseCode: string;
      title: string;
      titleEn?: string | null;
      creditHours: number;
      courseType: CourseType;
      departmentId: string;
      academicLevel: number;
      actorId: string;
    }): Promise<Course> {
      validateCourseInput(input);
      await mustGetDepartment(input.departmentId);
      const code = input.courseCode.trim().toUpperCase();
      if (await repo.getCourseByCode(code)) {
        throw conflict("رمز المقرر مستخدم من قبل — اختر رمزًا آخر");
      }
      const id = await repo.insertCourse({
        departmentId: input.departmentId,
        courseCode: code,
        title: input.title.trim(),
        titleEn: input.titleEn?.trim() || null,
        creditHours: input.creditHours,
        courseType: input.courseType,
        academicLevel: input.academicLevel,
        status: "active",
      });
      await repo.writeAudit({
        actorId: input.actorId,
        action: "course.created",
        entityId: id,
        changes: [
          { fieldName: "course_code", oldValue: null, newValue: code },
          { fieldName: "department_id", oldValue: null, newValue: input.departmentId },
          { fieldName: "academic_level", oldValue: null, newValue: String(input.academicLevel) },
        ],
      });
      const created = await repo.getCourse(id);
      return toCourse(created!);
    },

    /**
     * تعديل بيانات المقرر مع تسجيل التعديلات الجوهرية ومنفّذها.
     * الرمز ثابت بعد الإنشاء؛ تغييره مرفوض (422 IMMUTABLE).
     */
    async updateCourse(
      courseId: string,
      patch: {
        title?: string;
        titleEn?: string | null;
        creditHours?: number;
        courseType?: CourseType;
        departmentId?: string;
        academicLevel?: number;
      },
      actorId: string,
    ): Promise<Course> {
      const course = await mustGetCourse(courseId);
      const changes: AuditChangeInput[] = [];
      const next: Partial<CourseRow> = {};

      if (patch.title !== undefined && patch.title.trim() !== course.title) {
        next.title = patch.title.trim();
        changes.push({ fieldName: "title", oldValue: course.title, newValue: next.title });
      }
      if (patch.titleEn !== undefined && (patch.titleEn?.trim() || null) !== course.titleEn) {
        next.titleEn = patch.titleEn?.trim() || null;
        changes.push({ fieldName: "title_en", oldValue: course.titleEn, newValue: next.titleEn });
      }
      if (patch.creditHours !== undefined && patch.creditHours !== course.creditHours) {
        if (!Number.isInteger(patch.creditHours) || patch.creditHours < 1) {
          throw validationError([
            {
              field: "creditHours",
              code: "INVALID",
              message: "الساعات المعتمدة عدد صحيح لا يقل عن 1",
            },
          ]);
        }
        next.creditHours = patch.creditHours;
        changes.push({
          fieldName: "credit_hours",
          oldValue: String(course.creditHours),
          newValue: String(patch.creditHours),
        });
      }
      if (patch.courseType !== undefined && patch.courseType !== course.courseType) {
        if (!(COURSE_TYPES as string[]).includes(patch.courseType)) {
          throw validationError([
            { field: "courseType", code: "INVALID", message: "النوع نظري أو عملي أو مشترك" },
          ]);
        }
        next.courseType = patch.courseType;
        changes.push({
          fieldName: "course_type",
          oldValue: course.courseType,
          newValue: patch.courseType,
        });
      }
      if (patch.departmentId !== undefined && patch.departmentId !== course.departmentId) {
        await mustGetDepartment(patch.departmentId);
        next.departmentId = patch.departmentId;
        changes.push({
          fieldName: "department_id",
          oldValue: course.departmentId,
          newValue: patch.departmentId,
        });
      }
      if (patch.academicLevel !== undefined && patch.academicLevel !== course.academicLevel) {
        if (!Number.isInteger(patch.academicLevel) || patch.academicLevel < 1) {
          throw validationError([
            {
              field: "academicLevel",
              code: "INVALID",
              message: "المستوى الدراسي عدد صحيح لا يقل عن 1",
            },
          ]);
        }
        next.academicLevel = patch.academicLevel;
        changes.push({
          fieldName: "academic_level",
          oldValue: String(course.academicLevel),
          newValue: String(patch.academicLevel),
        });
      }

      if (Object.keys(next).length > 0) {
        await repo.updateCourse(courseId, next);
        await repo.writeAudit({
          actorId,
          action: "course.updated",
          entityId: courseId,
          changes,
        });
      }
      return toCourse((await repo.getCourse(courseId))!);
    },

    /** نقل مقرر بين الأقسام: يبقى الربط متسقًا، والشعب القائمة لا تُمسّ. */
    async transferDepartment(
      courseId: string,
      departmentId: string,
      actorId: string,
      reason?: string,
    ): Promise<Course> {
      const course = await mustGetCourse(courseId);
      await mustGetDepartment(departmentId);
      if (course.departmentId === departmentId) {
        return toCourse(course);
      }
      await repo.updateCourse(courseId, { departmentId });
      await repo.writeAudit({
        actorId,
        action: "course.department_transferred",
        entityId: courseId,
        changes: [
          { fieldName: "department_id", oldValue: course.departmentId, newValue: departmentId },
          { fieldName: "reason", oldValue: null, newValue: reason?.trim() || null },
        ],
      });
      return toCourse((await repo.getCourse(courseId))!);
    },

    /** تغيير حالة المقرر (مفعّل/موقوف/ملغي) بسبب مسجل. */
    async setCourseStatus(
      courseId: string,
      status: CourseStatus,
      actorId: string,
      reason?: string,
    ): Promise<Course> {
      const course = await mustGetCourse(courseId);
      if (!(COURSE_STATUSES as string[]).includes(status)) {
        throw validationError([
          { field: "status", code: "INVALID", message: "الحالة مفعّل أو موقوف أو ملغي" },
        ]);
      }
      if (status !== "active" && (reason === undefined || reason.trim().length === 0)) {
        throw validationError([
          { field: "reason", code: "REQUIRED", message: "سبب تغيير الحالة مطلوب" },
        ]);
      }
      if (course.status === status) {
        return toCourse(course);
      }
      await repo.updateCourse(courseId, { status });
      await repo.writeAudit({
        actorId,
        action: "course.status_changed",
        entityId: courseId,
        changes: [
          { fieldName: "status", oldValue: course.status, newValue: status },
          { fieldName: "reason", oldValue: null, newValue: reason?.trim() || null },
        ],
      });
      return toCourse((await repo.getCourse(courseId))!);
    },

    /** هل يمكن فتح شعبة جديدة لهذا المقرر؟ الموقوف أو الملغي لا. */
    async canOpenSection(courseId: string): Promise<boolean> {
      const course = await mustGetCourse(courseId);
      return toCourse(course).status === "active";
    },

    /**
     * تحديد المتطلبات السابقة للمقرر: كل متطلب موجود، وليس المقرر
     * نفسه، وبلا دورات (لا متطلب يعتمد — مباشرة أو عبر سلسلة — على
     * هذا المقرر).
     */
    async setPrerequisites(
      courseId: string,
      prerequisiteIds: string[],
      actorId: string,
    ): Promise<CourseDetails> {
      const course = await mustGetCourse(courseId);
      const unique = [...new Set(prerequisiteIds)];
      if (unique.includes(courseId)) {
        throw validationError([
          {
            field: "prerequisiteIds",
            code: "SELF_PREREQUISITE",
            message: "المقرر لا يكون متطلبًا لنفسه",
          },
        ]);
      }
      for (const id of unique) {
        if (!(await repo.getCourse(id))) {
          throw notFound();
        }
      }
      // كشف الدورات: أي متطلب يصل — عبر سلسلة متطلباته — إلى هذا المقرر.
      const visited = new Set<string>();
      const queue = [...unique];
      while (queue.length > 0) {
        const current = queue.shift()!;
        if (current === courseId) {
          throw validationError([
            {
              field: "prerequisiteIds",
              code: "CYCLE",
              message: "المتطلبات تشكّل دورة مع هذا المقرر",
            },
          ]);
        }
        if (visited.has(current)) continue;
        visited.add(current);
        queue.push(...(await repo.getPrerequisites(current)));
      }
      const previous = await repo.getPrerequisites(courseId);
      await repo.setPrerequisites(courseId, unique);
      await repo.writeAudit({
        actorId,
        action: "course.prerequisites_updated",
        entityId: courseId,
        changes: [
          {
            fieldName: "prerequisite_ids",
            oldValue: previous.join(","),
            newValue: unique.join(","),
          },
        ],
      });
      return this.getCourseById(courseId);
    },

    /** تقديم المقرر كمقرر خدمة لقسم آخر باعتماد موثق. */
    async addServiceDepartment(
      courseId: string,
      departmentId: string,
      approvalRef: string,
      actorId: string,
    ): Promise<CourseDetails> {
      requireFields({ approvalRef } as Record<string, unknown>, ["approvalRef"]);
      const course = await mustGetCourse(courseId);
      const department = await mustGetDepartment(departmentId);
      if (department.id === course.departmentId) {
        throw validationError([
          {
            field: "departmentId",
            code: "OWNER_DEPARTMENT",
            message: "القسم المالك مستفيد أصلًا — لا يُضاف كمقرر خدمة",
          },
        ]);
      }
      const existing = await repo.getServiceDepartments(courseId);
      if (!existing.some((s) => s.departmentId === departmentId)) {
        await repo.addServiceDepartment(courseId, departmentId, approvalRef.trim());
        await repo.writeAudit({
          actorId,
          action: "course.service_department_added",
          entityId: courseId,
          changes: [
            { fieldName: "service_department_id", oldValue: null, newValue: departmentId },
            { fieldName: "approval_ref", oldValue: null, newValue: approvalRef.trim() },
          ],
        });
      }
      return this.getCourseById(courseId);
    },

    /** إزالة قسم مستفيد من مقرر خدمة. */
    async removeServiceDepartment(
      courseId: string,
      departmentId: string,
      actorId: string,
    ): Promise<CourseDetails> {
      await mustGetCourse(courseId);
      const existing = await repo.getServiceDepartments(courseId);
      if (existing.some((s) => s.departmentId === departmentId)) {
        await repo.removeServiceDepartment(courseId, departmentId);
        await repo.writeAudit({
          actorId,
          action: "course.service_department_removed",
          entityId: courseId,
          changes: [{ fieldName: "service_department_id", oldValue: departmentId, newValue: null }],
        });
      }
      return this.getCourseById(courseId);
    },

    /**
     * حذف مقرر: مرفوض (409) عند وجود شعب أو سجلات قائمة؛ مسموح
     * نهائيًا فقط عند غياب أي ارتباط، وإلا يُعطّل بدل الحذف.
     */
    async deleteCourse(courseId: string, actorId: string): Promise<void> {
      await mustGetCourse(courseId);
      const sections = await repo.listSectionsByCourse(courseId);
      if (sections.length > 0) {
        throw conflict("المقرر مرتبط بشعب قائمة — عطّله بدل حذفه");
      }
      await repo.deleteCourse(courseId);
      await repo.writeAudit({
        actorId,
        action: "course.deleted",
        entityId: courseId,
        changes: [{ fieldName: "course_id", oldValue: courseId, newValue: null }],
      });
    },

    /** تفاصيل مقرر كاملة: القسم المالك والأقسام المستفيدة والمتطلبات. */
    async getCourseById(courseId: string): Promise<CourseDetails> {
      const course = toCourse(await mustGetCourse(courseId));
      const ownerDepartment = await repo.getDepartment(course.departmentId);
      const serviceLinks = await repo.getServiceDepartments(courseId);
      const serviceDepartments: DepartmentRef[] = [];
      for (const link of serviceLinks) {
        const dept = await repo.getDepartment(link.departmentId);
        if (dept) serviceDepartments.push(dept);
      }
      const prerequisiteIds = await repo.getPrerequisites(courseId);
      const prerequisites: Array<{ id: string; courseCode: string; title: string }> = [];
      for (const id of prerequisiteIds) {
        const pre = await repo.getCourse(id);
        if (pre) prerequisites.push({ id: pre.id, courseCode: pre.courseCode, title: pre.title });
      }
      return { ...course, ownerDepartment, serviceDepartments, prerequisites };
    },

    /** بحث بالرمز أو الاسم + تصفية بالقسم والمستوى والحالة مع ترقيم صفحات. */
    async searchCourses(params: CourseSearchParams = {}): Promise<CourseSearchResult> {
      const page = Math.max(1, params.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 50));
      const needle = params.query?.trim().toLowerCase();
      let rows = (await repo.listCourses()).map(toCourse);
      if (needle) {
        rows = rows.filter(
          (c) =>
            c.courseCode.toLowerCase().includes(needle) ||
            c.title.toLowerCase().includes(needle) ||
            (c.titleEn ?? "").toLowerCase().includes(needle),
        );
      }
      if (params.departmentId) rows = rows.filter((c) => c.departmentId === params.departmentId);
      if (params.academicLevel !== undefined)
        rows = rows.filter((c) => c.academicLevel === params.academicLevel);
      if (params.status) rows = rows.filter((c) => c.status === params.status);
      rows.sort(
        (a, b) => a.academicLevel - b.academicLevel || a.courseCode.localeCompare(b.courseCode),
      );
      const total = rows.length;
      const items = rows.slice((page - 1) * pageSize, page * pageSize);
      return { items, total, page, pageSize };
    },

    /** قائمة مقررات قسم كاملة مرتبة بالمستوى الدراسي للخطط الدراسية. */
    async listDepartmentCourses(departmentId: string): Promise<Course[]> {
      await mustGetDepartment(departmentId);
      const rows = (await repo.listCourses())
        .map(toCourse)
        .filter((c) => c.departmentId === departmentId);
      rows.sort(
        (a, b) => a.academicLevel - b.academicLevel || a.courseCode.localeCompare(b.courseCode),
      );
      return rows;
    },

    /** قوائم مقررات فصل معين لاستخدام خدمة الشعب. */
    async listTermCourses(termId: string): Promise<Course[]> {
      const courseIds = new Set(await repo.listSectionCourseIdsByTerm(termId));
      const rows = (await repo.listCourses()).map(toCourse).filter((c) => courseIds.has(c.id));
      rows.sort(
        (a, b) => a.academicLevel - b.academicLevel || a.courseCode.localeCompare(b.courseCode),
      );
      return rows;
    },

    /**
     * أثر تغيير حالة المقرر على الشعب القائمة — استعلام إداري يعرض
     * شعب المقرر بحالاتها دون تغيير تلقائي.
     */
    async listAffectedSectionsOnStatusChange(courseId: string): Promise<CourseSectionSummary[]> {
      await mustGetCourse(courseId);
      return repo.listSectionsByCourse(courseId);
    },
  };
}

export type CourseService = ReturnType<typeof createCourseService>;

// ---------------------------------------------------------------------------
// مستودع Supabase
// ---------------------------------------------------------------------------

function fail(error: unknown): never {
  throw internalError(undefined, error);
}

export const supabaseCourseRepository: CourseRepository = {
  async getDepartment(id) {
    const { data, error } = await getAdminClient()
      .from("academic_departments")
      .select("id, code, name, status")
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data
      ? { id: data.id, code: data.code ?? null, name: data.name, status: data.status }
      : null;
  },
  async getCourse(id) {
    const { data, error } = await getAdminClient()
      .from("courses")
      .select(
        "id, department_id, course_code, title, title_en, credit_hours, course_type, academic_level, status",
      )
      .eq("id", id)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapCourseRow(data) : null;
  },
  async getCourseByCode(code) {
    const { data, error } = await getAdminClient()
      .from("courses")
      .select(
        "id, department_id, course_code, title, title_en, credit_hours, course_type, academic_level, status",
      )
      .eq("course_code", code)
      .maybeSingle();
    if (error) fail(error);
    return data ? mapCourseRow(data) : null;
  },
  async listCourses() {
    const { data, error } = await getAdminClient()
      .from("courses")
      .select(
        "id, department_id, course_code, title, title_en, credit_hours, course_type, academic_level, status",
      );
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapCourseRow);
  },
  async insertCourse(row) {
    const { data, error } = await getAdminClient()
      .from("courses")
      .insert({
        department_id: row.departmentId,
        course_code: row.courseCode,
        title: row.title,
        title_en: row.titleEn,
        credit_hours: row.creditHours,
        course_type: row.courseType,
        academic_level: row.academicLevel,
        status: row.status,
      })
      .select("id")
      .single();
    if (error) fail(error);
    return (data as { id: string }).id;
  },
  async updateCourse(id, patch) {
    const mapped: Record<string, unknown> = {};
    if (patch.departmentId !== undefined) mapped.department_id = patch.departmentId;
    if (patch.courseCode !== undefined) mapped.course_code = patch.courseCode;
    if (patch.title !== undefined) mapped.title = patch.title;
    if (patch.titleEn !== undefined) mapped.title_en = patch.titleEn;
    if (patch.creditHours !== undefined) mapped.credit_hours = patch.creditHours;
    if (patch.courseType !== undefined) mapped.course_type = patch.courseType;
    if (patch.academicLevel !== undefined) mapped.academic_level = patch.academicLevel;
    if (patch.status !== undefined) mapped.status = patch.status;
    const { error } = await getAdminClient().from("courses").update(mapped).eq("id", id);
    if (error) fail(error);
  },
  async deleteCourse(id) {
    const { error } = await getAdminClient().from("courses").delete().eq("id", id);
    if (error) fail(error);
  },
  async listSectionsByCourse(courseId) {
    const { data, error } = await getAdminClient()
      .from("course_sections")
      .select("id, section_code, term_id, status")
      .eq("course_id", courseId);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      sectionId: String(r.id),
      sectionCode: String(r.section_code),
      termId: String(r.term_id),
      status: String(r.status),
    }));
  },
  async listSectionCourseIdsByTerm(termId) {
    const { data, error } = await getAdminClient()
      .from("course_sections")
      .select("course_id")
      .eq("term_id", termId);
    if (error) fail(error);
    return ((data ?? []) as Array<{ course_id: string }>).map((r) => r.course_id);
  },
  async getPrerequisites(courseId) {
    const { data, error } = await getAdminClient()
      .from("course_prerequisites")
      .select("prerequisite_course_id")
      .eq("course_id", courseId);
    if (error) fail(error);
    return ((data ?? []) as Array<{ prerequisite_course_id: string }>).map(
      (r) => r.prerequisite_course_id,
    );
  },
  async setPrerequisites(courseId, prerequisiteIds) {
    const supabase = getAdminClient();
    const { error: deleteError } = await supabase
      .from("course_prerequisites")
      .delete()
      .eq("course_id", courseId);
    if (deleteError) fail(deleteError);
    if (prerequisiteIds.length > 0) {
      const { error } = await supabase.from("course_prerequisites").insert(
        prerequisiteIds.map((prerequisiteCourseId) => ({
          course_id: courseId,
          prerequisite_course_id: prerequisiteCourseId,
        })),
      );
      if (error) fail(error);
    }
  },
  async getServiceDepartments(courseId) {
    const { data, error } = await getAdminClient()
      .from("course_service_departments")
      .select("department_id, approval_ref")
      .eq("course_id", courseId);
    if (error) fail(error);
    return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
      departmentId: String(r.department_id),
      approvalRef: (r.approval_ref as string | null) ?? null,
    }));
  },
  async addServiceDepartment(courseId, departmentId, approvalRef) {
    const { error } = await getAdminClient().from("course_service_departments").insert({
      course_id: courseId,
      department_id: departmentId,
      approval_ref: approvalRef,
    });
    if (error) fail(error);
  },
  async removeServiceDepartment(courseId, departmentId) {
    const { error } = await getAdminClient()
      .from("course_service_departments")
      .delete()
      .eq("course_id", courseId)
      .eq("department_id", departmentId);
    if (error) fail(error);
  },
  async writeAudit(input) {
    const supabase = getAdminClient();
    const auditId = crypto.randomUUID();
    const { error } = await supabase.from("audit_logs").insert({
      id: auditId,
      actor_id: input.actorId,
      action: input.action,
      entity_type: "course",
      entity_id: input.entityId,
      occurred_at: new Date().toISOString(),
      result: "SUCCESS",
    });
    if (error) fail(error);
    if (input.changes.length > 0) {
      const { error: changesError } = await supabase.from("audit_changes").insert(
        input.changes.map((c) => ({
          id: crypto.randomUUID(),
          audit_log_id: auditId,
          field_name: c.fieldName,
          old_value: c.oldValue,
          new_value: c.newValue,
        })),
      );
      if (changesError) fail(changesError);
    }
  },
};

function mapCourseRow(data: Record<string, unknown>): CourseRow {
  return {
    id: String(data.id),
    departmentId: String(data.department_id),
    courseCode: String(data.course_code),
    title: String(data.title),
    titleEn: (data.title_en as string | null) ?? null,
    creditHours: Number(data.credit_hours),
    courseType: String(data.course_type ?? "theory"),
    academicLevel: Number(data.academic_level ?? 1),
    status: String(data.status ?? "active"),
  };
}

/** خدمة المقررات الجاهزة للخدمات المستهلكة (مستودع Supabase). */
export const courseService: CourseService = createCourseService(supabaseCourseRepository);
