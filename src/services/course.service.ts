export type CourseType = "THEORY" | "LAB" | "HYBRID";
export type CourseStatus = "ACTIVE" | "SUSPENDED" | "ARCHIVED";

export interface CourseAuditEntry {
  id: string;
  courseId: string;
  action:
    | "CREATED"
    | "UPDATED"
    | "STATUS_CHANGED"
    | "DEPARTMENT_TRANSFERRED"
    | "PREREQUISITES_UPDATED"
    | "SERVICE_DEPARTMENTS_UPDATED"
    | "DELETE_BLOCKED_DEACTIVATED";
  performedBy: string;
  performedAt: string;
  summary: string;
  changes?: Record<string, { from: unknown; to: unknown }>;
}

export interface CourseSectionLink {
  sectionId: string;
  termId: string;
  status: "OPEN" | "CLOSED" | "COMPLETED";
}

export interface Course {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  creditHours: number;
  type: CourseType;
  ownerDepartmentId: string;
  level: number;
  serviceDepartmentIds: string[];
  prerequisiteIds: string[];
  termIds: string[];
  status: CourseStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
}

export interface CreateCourseInput {
  code: string;
  nameAr: string;
  nameEn: string;
  creditHours: number;
  type: CourseType;
  ownerDepartmentId: string;
  level: number;
  serviceDepartmentIds?: string[];
  prerequisiteIds?: string[];
  termIds?: string[];
  performedBy: string;
}

export interface UpdateCourseInput {
  code?: string;
  nameAr?: string;
  nameEn?: string;
  creditHours?: number;
  type?: CourseType;
  ownerDepartmentId?: string;
  level?: number;
  serviceDepartmentIds?: string[];
  prerequisiteIds?: string[];
  termIds?: string[];
  performedBy: string;
}

export interface CourseQueryFilters {
  search?: string;
  departmentId?: string;
  includeServiceDepartments?: boolean;
  level?: number;
  status?: CourseStatus;
  termId?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedCoursesResult {
  items: Course[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CourseDetails extends Course {
  prerequisites: Array<Pick<Course, "id" | "code" | "nameAr" | "nameEn" | "status">>;
  existingSectionsCount: number;
  activeSectionsCount: number;
  auditLogs: CourseAuditEntry[];
}

export interface CourseStatusImpact {
  courseId: string;
  code: string;
  previousStatus: CourseStatus;
  newStatus: CourseStatus;
  canOpenNewSections: boolean;
  existingSectionsCount: number;
  affectedOpenSectionsCount: number;
  warning?: string;
}

export class CourseServiceError extends Error {
  public readonly code:
    | "DUPLICATE_COURSE_CODE"
    | "COURSE_NOT_FOUND"
    | "INVALID_INPUT"
    | "INVALID_PREREQUISITE"
    | "SECTION_CREATION_BLOCKED"
    | "DELETE_BLOCKED_HAS_RECORDS";

  constructor(code: CourseServiceError["code"], message: string) {
    super(message);
    this.name = "CourseServiceError";
    this.code = code;
  }
}

export class CourseService {
  private readonly courses = new Map<string, Course>();
  private readonly sectionLinks = new Map<string, CourseSectionLink[]>();
  private readonly auditLogs: CourseAuditEntry[] = [];
  private idCounter = 1;
  private auditCounter = 1;

  private normalizeCode(code: string): string {
    return code.trim().toUpperCase();
  }

  private generateId(prefix: string, counter: number): string {
    return `${prefix}_${counter}`;
  }

  private assertValidLevel(level: number): void {
    if (!Number.isInteger(level) || level < 1 || level > 12) {
      throw new CourseServiceError(
        "INVALID_INPUT",
        "المستوى الدراسي يجب أن يكون رقماً صحيحاً بين 1 و 12.",
      );
    }
  }

  private assertValidCreditHours(creditHours: number): void {
    if (!Number.isFinite(creditHours) || creditHours <= 0 || creditHours > 12) {
      throw new CourseServiceError(
        "INVALID_INPUT",
        "الساعات المعتمدة يجب أن تكون أكبر من صفر ولا تتجاوز 12.",
      );
    }
  }

  private assertUniqueCode(code: string, excludeCourseId?: string): void {
    const normalized = this.normalizeCode(code);
    for (const course of this.courses.values()) {
      if (course.id !== excludeCourseId && course.code === normalized) {
        throw new CourseServiceError(
          "DUPLICATE_COURSE_CODE",
          `رمز المقرر "${normalized}" مستخدم مسبقاً في الجامعة. يجب أن يكون الرمز فريداً.`,
        );
      }
    }
  }

  private assertValidPrerequisites(prerequisiteIds: string[], currentCourseId?: string): string[] {
    const uniqueIds = Array.from(new Set(prerequisiteIds.map((id) => id.trim()).filter(Boolean)));
    for (const prereqId of uniqueIds) {
      if (currentCourseId && prereqId === currentCourseId) {
        throw new CourseServiceError(
          "INVALID_PREREQUISITE",
          "لا يمكن تعيين المقرر كمتطلب سابق لنفسه.",
        );
      }
      if (!this.courses.has(prereqId)) {
        throw new CourseServiceError(
          "INVALID_PREREQUISITE",
          `المتطلب السابق بالمعرّف "${prereqId}" غير موجود.`,
        );
      }
    }
    return uniqueIds;
  }

  private recordAudit(entry: Omit<CourseAuditEntry, "id" | "performedAt">): CourseAuditEntry {
    const record: CourseAuditEntry = {
      ...entry,
      id: this.generateId("aud", this.auditCounter++),
      performedAt: new Date().toISOString(),
    };
    this.auditLogs.push(record);
    return record;
  }

  public createCourse(input: CreateCourseInput): Course {
    const code = this.normalizeCode(input.code);
    if (!code) {
      throw new CourseServiceError("INVALID_INPUT", "رمز المقرر مطلوب.");
    }
    if (!input.nameAr.trim() || !input.nameEn.trim()) {
      throw new CourseServiceError("INVALID_INPUT", "اسم المقرر بالعربية والإنجليزية مطلوب.");
    }
    if (!input.ownerDepartmentId.trim()) {
      throw new CourseServiceError("INVALID_INPUT", "القسم المالك للمقرر مطلوب.");
    }
    if (!input.performedBy.trim()) {
      throw new CourseServiceError("INVALID_INPUT", "معرّف منفّذ العملية مطلوب.");
    }

    this.assertValidCreditHours(input.creditHours);
    this.assertValidLevel(input.level);
    this.assertUniqueCode(code);

    const prerequisiteIds = this.assertValidPrerequisites(input.prerequisiteIds ?? []);
    const ownerDepartmentId = input.ownerDepartmentId.trim();
    const serviceDepartmentIds = Array.from(
      new Set((input.serviceDepartmentIds ?? []).map((d) => d.trim()).filter(Boolean)),
    ).filter((deptId) => deptId !== ownerDepartmentId);
    const termIds = Array.from(new Set((input.termIds ?? []).map((t) => t.trim()).filter(Boolean)));

    const now = new Date().toISOString();
    const id = this.generateId("crs", this.idCounter++);
    const course: Course = {
      id,
      code,
      nameAr: input.nameAr.trim(),
      nameEn: input.nameEn.trim(),
      creditHours: input.creditHours,
      type: input.type,
      ownerDepartmentId,
      level: input.level,
      serviceDepartmentIds,
      prerequisiteIds,
      termIds,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
      createdBy: input.performedBy.trim(),
      updatedBy: input.performedBy.trim(),
    };

    this.courses.set(id, course);
    this.recordAudit({
      courseId: id,
      action: "CREATED",
      performedBy: course.createdBy,
      summary: `تم إنشاء المقرر ${course.code} - ${course.nameAr} وربطه بالقسم ${course.ownerDepartmentId} والمستوى ${course.level}.`,
    });

    return { ...course };
  }

  public updateCourse(courseId: string, input: UpdateCourseInput): Course {
    const existing = this.courses.get(courseId);
    if (!existing) {
      throw new CourseServiceError("COURSE_NOT_FOUND", `المقرر "${courseId}" غير موجود.`);
    }
    if (!input.performedBy.trim()) {
      throw new CourseServiceError("INVALID_INPUT", "معرّف منفّذ العملية مطلوب.");
    }

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const updated: Course = { ...existing };

    if (input.code !== undefined) {
      const normalized = this.normalizeCode(input.code);
      if (!normalized) {
        throw new CourseServiceError("INVALID_INPUT", "رمز المقرر لا يمكن أن يكون فارغاً.");
      }
      if (normalized !== existing.code) {
        this.assertUniqueCode(normalized, courseId);
        changes.code = { from: existing.code, to: normalized };
        updated.code = normalized;
      }
    }

    if (input.nameAr !== undefined && input.nameAr.trim() !== existing.nameAr) {
      changes.nameAr = { from: existing.nameAr, to: input.nameAr.trim() };
      updated.nameAr = input.nameAr.trim();
    }

    if (input.nameEn !== undefined && input.nameEn.trim() !== existing.nameEn) {
      changes.nameEn = { from: existing.nameEn, to: input.nameEn.trim() };
      updated.nameEn = input.nameEn.trim();
    }

    if (input.creditHours !== undefined && input.creditHours !== existing.creditHours) {
      this.assertValidCreditHours(input.creditHours);
      changes.creditHours = { from: existing.creditHours, to: input.creditHours };
      updated.creditHours = input.creditHours;
    }

    if (input.type !== undefined && input.type !== existing.type) {
      changes.type = { from: existing.type, to: input.type };
      updated.type = input.type;
    }

    if (input.level !== undefined && input.level !== existing.level) {
      this.assertValidLevel(input.level);
      changes.level = { from: existing.level, to: input.level };
      updated.level = input.level;
    }

    let departmentTransferred = false;
    if (
      input.ownerDepartmentId !== undefined &&
      input.ownerDepartmentId.trim() !== existing.ownerDepartmentId
    ) {
      const newOwner = input.ownerDepartmentId.trim();
      if (!newOwner) {
        throw new CourseServiceError("INVALID_INPUT", "القسم المالك لا يمكن أن يكون فارغاً.");
      }
      changes.ownerDepartmentId = { from: existing.ownerDepartmentId, to: newOwner };
      updated.ownerDepartmentId = newOwner;
      updated.serviceDepartmentIds = updated.serviceDepartmentIds.filter((d) => d !== newOwner);
      departmentTransferred = true;
    }

    if (input.serviceDepartmentIds !== undefined) {
      const cleaned = Array.from(
        new Set(input.serviceDepartmentIds.map((d) => d.trim()).filter(Boolean)),
      ).filter((d) => d !== updated.ownerDepartmentId);
      if (JSON.stringify(cleaned) !== JSON.stringify(existing.serviceDepartmentIds)) {
        changes.serviceDepartmentIds = {
          from: existing.serviceDepartmentIds,
          to: cleaned,
        };
        updated.serviceDepartmentIds = cleaned;
      }
    }

    if (input.prerequisiteIds !== undefined) {
      const validated = this.assertValidPrerequisites(input.prerequisiteIds, courseId);
      if (JSON.stringify(validated) !== JSON.stringify(existing.prerequisiteIds)) {
        changes.prerequisiteIds = {
          from: existing.prerequisiteIds,
          to: validated,
        };
        updated.prerequisiteIds = validated;
      }
    }

    if (input.termIds !== undefined) {
      const cleanedTerms = Array.from(new Set(input.termIds.map((t) => t.trim()).filter(Boolean)));
      if (JSON.stringify(cleanedTerms) !== JSON.stringify(existing.termIds)) {
        changes.termIds = { from: existing.termIds, to: cleanedTerms };
        updated.termIds = cleanedTerms;
      }
    }

    updated.updatedAt = new Date().toISOString();
    updated.updatedBy = input.performedBy.trim();
    this.courses.set(courseId, updated);

    if (Object.keys(changes).length > 0) {
      this.recordAudit({
        courseId,
        action: departmentTransferred ? "DEPARTMENT_TRANSFERRED" : "UPDATED",
        performedBy: updated.updatedBy,
        summary: departmentTransferred
          ? `تم نقل المقرر ${updated.code} من القسم ${existing.ownerDepartmentId} إلى ${updated.ownerDepartmentId}.`
          : `تم تحديث بيانات المقرر ${updated.code}.`,
        changes,
      });
    }

    return { ...updated };
  }

  public attachSectionRecord(courseId: string, section: CourseSectionLink): void {
    const course = this.courses.get(courseId);
    if (!course) {
      throw new CourseServiceError("COURSE_NOT_FOUND", `المقرر "${courseId}" غير موجود.`);
    }
    if (section.status === "OPEN" && !this.canOpenSection(courseId)) {
      throw new CourseServiceError(
        "SECTION_CREATION_BLOCKED",
        `لا يمكن فتح شعبة جديدة للمقرر "${course.code}" لأن حالته الحالية "${course.status}".`,
      );
    }

    const list = this.sectionLinks.get(courseId) ?? [];
    list.push(section);
    this.sectionLinks.set(courseId, list);
  }

  public canOpenSection(courseId: string): boolean {
    const course = this.courses.get(courseId);
    if (!course) {
      throw new CourseServiceError("COURSE_NOT_FOUND", `المقرر "${courseId}" غير موجود.`);
    }
    return course.status === "ACTIVE";
  }

  public changeCourseStatus(
    courseId: string,
    newStatus: CourseStatus,
    performedBy: string,
  ): CourseStatusImpact {
    const course = this.courses.get(courseId);
    if (!course) {
      throw new CourseServiceError("COURSE_NOT_FOUND", `المقرر "${courseId}" غير موجود.`);
    }
    const previousStatus = course.status;
    const links = this.sectionLinks.get(courseId) ?? [];
    const affectedOpenSectionsCount = links.filter((s) => s.status === "OPEN").length;

    course.status = newStatus;
    course.updatedAt = new Date().toISOString();
    course.updatedBy = performedBy.trim();

    this.recordAudit({
      courseId,
      action: "STATUS_CHANGED",
      performedBy: course.updatedBy,
      summary: `تم تغيير حالة المقرر ${course.code} من ${previousStatus} إلى ${newStatus}.`,
      changes: { status: { from: previousStatus, to: newStatus } },
    });

    const canOpenNewSections = newStatus === "ACTIVE";
    const warning =
      !canOpenNewSections && affectedOpenSectionsCount > 0
        ? `تنبيه: يوجد ${affectedOpenSectionsCount} شعبة مفتوحة قائمة للمقرر وسيُمنع فتح شعب جديدة.`
        : undefined;

    return {
      courseId: course.id,
      code: course.code,
      previousStatus,
      newStatus,
      canOpenNewSections,
      existingSectionsCount: links.length,
      affectedOpenSectionsCount,
      warning,
    };
  }

  public deleteOrDeactivateCourse(
    courseId: string,
    performedBy: string,
  ): { deleted: boolean; course: Course; reason: string } {
    const course = this.courses.get(courseId);
    if (!course) {
      throw new CourseServiceError("COURSE_NOT_FOUND", `المقرر "${courseId}" غير موجود.`);
    }

    const links = this.sectionLinks.get(courseId) ?? [];
    if (links.length > 0) {
      course.status = "ARCHIVED";
      course.updatedAt = new Date().toISOString();
      course.updatedBy = performedBy.trim();

      this.recordAudit({
        courseId,
        action: "DELETE_BLOCKED_DEACTIVATED",
        performedBy: course.updatedBy,
        summary: `تم منع حذف المقرر ${course.code} لارتباطه بـ ${links.length} سجل/شعبة وتم تعطيله (ARCHIVED) حفاظاً على السجلات التاريخية.`,
      });

      return {
        deleted: false,
        course: { ...course },
        reason: `لا يمكن حذف المقرر لوجود ${links.length} شعب/سجلات مرتبطة به؛ تم تحويل حالته إلى ARCHIVED.`,
      };
    }

    this.courses.delete(courseId);
    return {
      deleted: true,
      course: { ...course },
      reason: "تم حذف المقرر لعدم وجود شعب أو سجلات مرتبطة به.",
    };
  }

  public queryCourses(filters: CourseQueryFilters = {}): PaginatedCoursesResult {
    const page = Math.max(1, filters.page ?? 1);
    const limit = Math.max(1, Math.min(100, filters.limit ?? 20));
    const search = filters.search?.trim().toLowerCase();

    let result = Array.from(this.courses.values());

    if (search) {
      result = result.filter(
        (c) =>
          c.code.toLowerCase().includes(search) ||
          c.nameAr.toLowerCase().includes(search) ||
          c.nameEn.toLowerCase().includes(search),
      );
    }

    if (filters.departmentId) {
      const dept = filters.departmentId.trim();
      result = result.filter((c) =>
        filters.includeServiceDepartments
          ? c.ownerDepartmentId === dept || c.serviceDepartmentIds.includes(dept)
          : c.ownerDepartmentId === dept,
      );
    }

    if (filters.level !== undefined) {
      result = result.filter((c) => c.level === filters.level);
    }

    if (filters.status) {
      result = result.filter((c) => c.status === filters.status);
    }

    if (filters.termId) {
      const term = filters.termId.trim();
      result = result.filter((c) => c.termIds.includes(term));
    }

    const total = result.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    const items = result.slice(start, start + limit).map((c) => ({ ...c }));

    return { items, total, page, limit, totalPages };
  }

  public getDepartmentCurriculumCourses(
    departmentId: string,
    includeServiceDepartments = true,
  ): Course[] {
    const dept = departmentId.trim();
    return Array.from(this.courses.values())
      .filter((c) =>
        includeServiceDepartments
          ? c.ownerDepartmentId === dept || c.serviceDepartmentIds.includes(dept)
          : c.ownerDepartmentId === dept,
      )
      .sort((a, b) => a.level - b.level || a.code.localeCompare(b.code))
      .map((c) => ({ ...c }));
  }

  public getCoursesForTerm(termId: string, onlyActive = true): Course[] {
    const term = termId.trim();
    return Array.from(this.courses.values())
      .filter((c) => c.termIds.includes(term) && (!onlyActive || c.status === "ACTIVE"))
      .map((c) => ({ ...c }));
  }

  public getCourseDetails(courseId: string): CourseDetails {
    const course = this.courses.get(courseId);
    if (!course) {
      throw new CourseServiceError("COURSE_NOT_FOUND", `المقرر "${courseId}" غير موجود.`);
    }
    const links = this.sectionLinks.get(courseId) ?? [];
    const prerequisites = course.prerequisiteIds
      .map((id) => this.courses.get(id))
      .filter((c): c is Course => Boolean(c))
      .map(({ id, code, nameAr, nameEn, status }) => ({
        id,
        code,
        nameAr,
        nameEn,
        status,
      }));

    return {
      ...course,
      prerequisites,
      existingSectionsCount: links.length,
      activeSectionsCount: links.filter((s) => s.status === "OPEN").length,
      auditLogs: this.auditLogs.filter((entry) => entry.courseId === courseId),
    };
  }
}
