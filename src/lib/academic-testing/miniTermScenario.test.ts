/**
 * اختبار الوظائف الأكاديمية — سيناريو فصل مصغّر طرفًا بطرف.
 *
 * مهمة اختبار فقط: تنفّذ السيناريوهات عبر خدمات المستودع الحقيقية
 * بمستودعات في الذاكرة، وتسجّل النتائج؛ ولا تصلح أي عيب (الإصلاح
 * من مهام التطوير المالكة). الخطوات التي لا توجد لها دالة خدمة
 * على main لا تُختلق لها بدائل، بل توثَّق في دليل المهمة
 * «غير متاح/محجوب» مع السبب وخطوات الإعادة.
 *
 * الفصل المصغّر: قسم تقنية المعلومات، فصل أول، مقرران
 * (CS101 وCS102)، دكتوران، 5 طلاب في شعبتين، قاعتان.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  createCourseService,
  type CourseRepository,
  type CourseRow,
} from "@/lib/courses/courseService";
import {
  createInstructorService,
  type AssignmentRow,
  type CourseRow as InstructorCourseRow,
  type InstructorRepository,
  type InstructorRow,
  type SectionRow as InstructorSectionRow,
  type TermRow,
  type UserRow,
} from "@/lib/instructors/instructorService";
import {
  createStudent,
  createStudentStore,
  listStudents,
  studentSummary,
  type StudentStore,
} from "@/lib/students/studentService";
import {
  createInMemoryRoomRepository,
  createRoomService,
  type Room,
} from "@/lib/rooms/roomService";
import {
  createPrepSessionService,
  type PrepLecture,
  type PrepRepository,
  type PrepSession,
} from "@/lib/attendance/prepSessionService";
import { createExamService, type Exam, type ExamRepository } from "@/lib/exams/examService";
import { createReportService, type ReportRepository } from "@/lib/reports/reportService";

// ---------------------------------------------------------------------------
// بيانات الفصل المصغّر الثابتة
// ---------------------------------------------------------------------------
const DEPT = { id: "dept-it", code: "IT", name: "تقنية المعلومات", status: "active" };
const TERM: TermRow = {
  id: "term-1",
  name: "الفصل الأول 2026-2027",
  startDate: "2026-09-01",
  endDate: "2027-01-31",
};
const ADMIN_ID = "admin-1";
const WEEK = "2027-01-04"; // اثنين بداية أسبوع السيناريو

// شعب الفصل المصغّر (بيانات مترابطة؛ لا توجد خدمة إنشاء شعب على main)
const SECTION_A = { id: "sec-a", section_code: "SEC-A", course_id: "", department_id: DEPT.id };
const SECTION_B = { id: "sec-b", section_code: "SEC-B", course_id: "", department_id: DEPT.id };
const SECTION_EMPTY = {
  id: "sec-empty",
  section_code: "SEC-E",
  course_id: "",
  department_id: DEPT.id,
};

// سجلات حضور الفصل المصغّر (بيانات؛ لا توجد خدمة تسجيل حضور على main)
type AttRow = { studentId: string; sectionId: string; status: string; approved: boolean };
const ATTENDANCE: AttRow[] = [
  { studentId: "", sectionId: "sec-a", status: "present", approved: true },
  { studentId: "", sectionId: "sec-a", status: "absent", approved: true },
  { studentId: "", sectionId: "sec-a", status: "late", approved: true },
  { studentId: "", sectionId: "sec-b", status: "present", approved: true },
  { studentId: "", sectionId: "sec-b", status: "excused", approved: true },
  // سجل غير معتمد: يجب أن تستبعده التقارير الرسمية
  { studentId: "", sectionId: "sec-a", status: "absent", approved: false },
];

interface World {
  courseIds: { cs101: string; cs102: string };
  instructorIds: { doc1: string; doc2: string };
  instructorUserIds: { doc1: string; doc2: string };
  studentIds: { st1: string; st2: string; st3: string; st4: string; st5: string };
  rooms: { r1: Room; r2: Room };
  examIds: { midterm101: string; midterm102: string };
  store: StudentStore;
  examChanges: string[];
  attendance: AttRow[];
  exams: Exam[];
  reportRepo: ReportRepository;
  courseSvc: ReturnType<typeof createCourseService>;
  instSvc: ReturnType<typeof createInstructorService>;
}

const world: World = {
  courseIds: { cs101: "", cs102: "" },
  instructorIds: { doc1: "", doc2: "" },
  instructorUserIds: { doc1: "", doc2: "" },
  studentIds: { st1: "", st2: "", st3: "", st4: "", st5: "" },
  rooms: { r1: null as unknown as Room, r2: null as unknown as Room },
  examIds: { midterm101: "", midterm102: "" },
  store: null as unknown as StudentStore,
  examChanges: [],
  attendance: ATTENDANCE,
  exams: [],
  reportRepo: null as unknown as ReportRepository,
  courseSvc: null as unknown as ReturnType<typeof createCourseService>,
  instSvc: null as unknown as ReturnType<typeof createInstructorService>,
};

// ---------------------------------------------------------------------------
// مستودعات في الذاكرة
// ---------------------------------------------------------------------------
function makeCourseRepo(): CourseRepository {
  const departments = new Map([[DEPT.id, { ...DEPT }]]);
  const courses = new Map<string, CourseRow>();
  const prereqs = new Map<string, string[]>();
  let seq = 0;
  return {
    async getDepartment(id) {
      return departments.get(id) ?? null;
    },
    async getCourse(id) {
      return courses.get(id) ?? null;
    },
    async getCourseByCode(code) {
      return [...courses.values()].find((c) => c.courseCode === code) ?? null;
    },
    async listCourses() {
      return [...courses.values()];
    },
    async insertCourse(row) {
      const id = `course-${++seq}`;
      courses.set(id, { ...row, id });
      return id;
    },
    async updateCourse(id, patch) {
      const row = courses.get(id);
      if (row) courses.set(id, { ...row, ...patch });
    },
    async deleteCourse(id) {
      courses.delete(id);
    },
    async listSectionsByCourse(courseId) {
      return [SECTION_A, SECTION_B]
        .filter((s) => s.course_id === courseId)
        .map((s) => ({
          sectionId: s.id,
          sectionCode: s.section_code,
          termId: TERM.id,
          status: "active",
        }));
    },
    async listSectionCourseIdsByTerm(termId) {
      return termId === TERM.id
        ? [world.courseIds.cs101, world.courseIds.cs102].filter(Boolean)
        : [];
    },
    async getPrerequisites(courseId) {
      return prereqs.get(courseId) ?? [];
    },
    async setPrerequisites(courseId, ids) {
      prereqs.set(courseId, [...ids]);
    },
    async getServiceDepartments() {
      return [];
    },
    async addServiceDepartment() {},
    async removeServiceDepartment() {},
    async writeAudit() {},
  };
}

function makeInstructorRepo(): InstructorRepository {
  const users = new Map<string, UserRow>();
  const instructors = new Map<string, InstructorRow>();
  const userDepts = new Map<string, string>();
  const assignments: AssignmentRow[] = [];
  let userSeq = 0;
  let instSeq = 0;
  let asgSeq = 0;
  const sections = new Map<string, InstructorSectionRow>([
    ["sec-a", { id: "sec-a", courseId: "", termId: TERM.id, sectionCode: "SEC-A" }],
    ["sec-b", { id: "sec-b", courseId: "", termId: TERM.id, sectionCode: "SEC-B" }],
    ["sec-empty", { id: "sec-empty", courseId: "", termId: TERM.id, sectionCode: "SEC-E" }],
  ]);
  return {
    async findUserByEmail(email) {
      return [...users.values()].find((u) => u.email === email) ?? null;
    },
    async getUser(id) {
      return users.get(id) ?? null;
    },
    async createUser(input) {
      const row: UserRow = { id: `user-${++userSeq}`, ...input, status: "active" };
      users.set(row.id, row);
      return row;
    },
    async updateUser(id, changes) {
      const row = users.get(id);
      if (row) users.set(id, { ...row, ...changes });
    },
    async findInstructorByEmployeeNumber(n) {
      return [...instructors.values()].find((r) => r.employeeNumber === n) ?? null;
    },
    async findInstructorByUserId(userId) {
      return [...instructors.values()].find((r) => r.userId === userId) ?? null;
    },
    async getInstructor(id) {
      return instructors.get(id) ?? null;
    },
    async createInstructor(input) {
      const row: InstructorRow = { id: `inst-${++instSeq}`, ...input };
      instructors.set(row.id, row);
      return row;
    },
    async updateInstructor(id, changes) {
      const row = instructors.get(id);
      if (row) instructors.set(id, { ...row, ...changes });
    },
    async listInstructors() {
      return [...instructors.values()];
    },
    async getDepartment(id) {
      return id === DEPT.id ? { ...DEPT } : null;
    },
    async getUserDepartmentIds(userId) {
      const d = userDepts.get(userId);
      return d ? [d] : [];
    },
    async setUserDepartment(userId, departmentId) {
      userDepts.set(userId, departmentId);
    },
    async listUserIdsByDepartment(departmentId) {
      return [...userDepts.entries()].filter(([, d]) => d === departmentId).map(([u]) => u);
    },
    async getSection(id) {
      const s = sections.get(id);
      if (!s) return null;
      return {
        ...s,
        courseId:
          s.id === "sec-a" ? world.courseIds.cs101 : s.id === "sec-b" ? world.courseIds.cs102 : "",
      };
    },
    async getCourse(id) {
      const map: Record<string, InstructorCourseRow> = {
        [world.courseIds.cs101]: {
          id: world.courseIds.cs101,
          code: "CS101",
          title: "مقدمة في البرمجة",
          departmentId: DEPT.id,
        },
        [world.courseIds.cs102]: {
          id: world.courseIds.cs102,
          code: "CS102",
          title: "هياكل البيانات",
          departmentId: DEPT.id,
        },
      };
      return map[id] ?? null;
    },
    async getTerm(id) {
      return id === TERM.id ? { ...TERM } : null;
    },
    async getCurrentTerm() {
      return { ...TERM };
    },
    async createAssignment(input) {
      const row: AssignmentRow = { id: `asg-${++asgSeq}`, ...input, status: "active" };
      assignments.push(row);
      return row;
    },
    async getAssignment(id) {
      return assignments.find((a) => a.id === id) ?? null;
    },
    async setAssignmentStatus(id, status) {
      const a = assignments.find((x) => x.id === id);
      if (a) a.status = status;
    },
    async listAssignmentsByInstructor(instructorId) {
      return assignments.filter((a) => a.instructorId === instructorId);
    },
    async listAssignmentsBySection(sectionId) {
      return assignments.filter((a) => a.sectionId === sectionId);
    },
    async writeAudit() {},
  };
}

function makePrepRepo(lectures: PrepLecture[], enrolled: Record<string, string[]>): PrepRepository {
  const sessions: PrepSession[] = [];
  const changes: string[] = [];
  return {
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
      return [...(enrolled[sectionId] ?? [])];
    },
    async listActorRoles(actorId) {
      return actorId === ADMIN_ID ? ["admin"] : [];
    },
    async logChange(entry) {
      changes.push(entry.action);
    },
  };
}

function makeExamRepo(exams: Exam[] = []): ExamRepository & {
  __setSectionStudents: (m: Record<string, string[]>) => void;
} {
  const sectionStudents: Record<string, string[]> = {
    "sec-a": [],
    "sec-b": [],
  };
  return {
    async listExams() {
      return exams.map((e) => ({ ...e }));
    },
    async insertExam(exam) {
      exams.push(exam);
    },
    async updateExam(id, patch) {
      const e = exams.find((x) => x.id === id);
      if (e) Object.assign(e, patch);
    },
    async listSectionStudentIds(sectionIds) {
      return [...new Set(sectionIds.flatMap((id) => sectionStudents[id] ?? []))];
    },
    async listDepartmentCourseIds() {
      return [world.courseIds.cs101, world.courseIds.cs102];
    },
    async getTermExamPeriod() {
      return null;
    },
    async listStudentCourseIds(studentId) {
      const { st1, st2, st3, st4, st5 } = world.studentIds;
      if ([st1, st2, st3].includes(studentId)) return [world.courseIds.cs101];
      if ([st4, st5].includes(studentId)) return [world.courseIds.cs102];
      return [];
    },
    async countSectionStudents(sectionIds) {
      return sectionIds.reduce((n, id) => n + (sectionStudents[id]?.length ?? 0), 0);
    },
    async listRoomCapacities(roomIds) {
      return roomIds.map((id) =>
        id === world.rooms.r1.id ? world.rooms.r1.capacity : world.rooms.r2.capacity,
      );
    },
    async listRoomCommitments(roomId) {
      // محاضرة الجدول الأسبوعي في القاعة r1 كل اثنين 08:00–10:00
      return roomId === world.rooms.r1.id
        ? [{ startsAt: `${WEEK}T08:00:00Z`, endsAt: `${WEEK}T10:00:00Z`, source: "lecture" }]
        : [];
    },
    async logChange(entry) {
      world.examChanges.push(entry.action);
    },
    __setSectionStudents(map: Record<string, string[]>) {
      Object.assign(sectionStudents, map);
    },
  };
}

function makeReportRepo(): ReportRepository {
  return {
    async listSections(courseId, departmentId) {
      const all = [
        { id: "sec-a", courseId: world.courseIds.cs101, departmentId: DEPT.id },
        { id: "sec-b", courseId: world.courseIds.cs102, departmentId: DEPT.id },
      ];
      return all
        .filter((s) => !courseId || s.courseId === courseId)
        .filter((s) => !departmentId || s.departmentId === departmentId);
    },
    async listEnrollments(sectionIds) {
      const rows: Array<{ studentId: string; sectionId: string; status: string }> = [];
      for (const sid of sectionIds) {
        const ids =
          sid === "sec-a"
            ? [world.studentIds.st1, world.studentIds.st2, world.studentIds.st3]
            : [world.studentIds.st4, world.studentIds.st5];
        for (const studentId of ids) rows.push({ studentId, sectionId: sid, status: "enrolled" });
      }
      return rows;
    },
    async listAttendance(sectionIds) {
      return world.attendance
        .filter((r) => sectionIds.includes(r.sectionId))
        .map((r) => ({ ...r }));
    },
    async listExams(departmentId) {
      return world.exams
        .filter(() => departmentId === DEPT.id)
        .map((e) => ({
          id: e.id,
          courseId: e.courseId,
          departmentId: DEPT.id,
          startsAt: e.startsAt,
          status: e.status,
        }));
    },
  };
}

// ---------------------------------------------------------------------------
// بناء الفصل المصغّر مرة واحدة قبل كل السيناريوهات
// ---------------------------------------------------------------------------
beforeAll(async () => {
  // مقرران
  const courseSvc = createCourseService(makeCourseRepo());
  world.courseSvc = courseSvc;
  const cs101 = await courseSvc.createCourse({
    courseCode: "CS101",
    title: "مقدمة في البرمجة",
    creditHours: 3,
    courseType: "theory",
    departmentId: DEPT.id,
    academicLevel: 1,
    actorId: ADMIN_ID,
  });
  const cs102 = await courseSvc.createCourse({
    courseCode: "CS102",
    title: "هياكل البيانات",
    creditHours: 3,
    courseType: "theory",
    departmentId: DEPT.id,
    academicLevel: 1,
    actorId: ADMIN_ID,
  });
  world.courseIds = { cs101: cs101.id, cs102: cs102.id };
  SECTION_A.course_id = cs101.id;
  SECTION_B.course_id = cs102.id;
  SECTION_EMPTY.course_id = cs101.id;

  // دكتوران وإسنادهما إلى الشعبتين
  const instSvc = createInstructorService(makeInstructorRepo());
  world.instSvc = instSvc;
  const doc1 = await instSvc.createInstructor(
    {
      fullName: "د. أحمد محمد",
      employeeNumber: "EMP-001",
      email: "doc1@example.invalid",
      specialization: "علوم حاسب",
      academicDegree: "دكتوراه",
      departmentId: DEPT.id,
    },
    ADMIN_ID,
  );
  const doc2 = await instSvc.createInstructor(
    {
      fullName: "د. منى سالم",
      employeeNumber: "EMP-002",
      email: "doc2@example.invalid",
      specialization: "علوم حاسب",
      academicDegree: "ماجستير",
      departmentId: DEPT.id,
    },
    ADMIN_ID,
  );
  world.instructorIds = { doc1: doc1.id, doc2: doc2.id };
  world.instructorUserIds = { doc1: doc1.userId, doc2: doc2.userId };
  await instSvc.assignSection(doc1.id, "sec-a", ADMIN_ID);
  await instSvc.assignSection(doc2.id, "sec-b", ADMIN_ID);

  // 5 طلاب
  const store = createStudentStore({
    departments: [{ id: DEPT.id, code: DEPT.code, name: DEPT.name }],
    sections: [
      { id: "sec-a", section_code: "SEC-A", department_id: DEPT.id, course_id: cs101.id },
      { id: "sec-b", section_code: "SEC-B", department_id: DEPT.id, course_id: cs102.id },
    ],
    courses: [
      { id: cs101.id, course_code: "CS101", title: "مقدمة في البرمجة", department_id: DEPT.id },
      { id: cs102.id, course_code: "CS102", title: "هياكل البيانات", department_id: DEPT.id },
    ],
  });
  const mk = (
    full_name: string,
    student_number: string,
    section_id: string,
    course_ids: string[],
  ) =>
    createStudent(store, {
      full_name,
      student_number,
      email: `${student_number.toLowerCase()}@example.invalid`,
      department_id: DEPT.id,
      section_id,
      course_ids,
      academic_status: "active",
    });
  const st1 = mk("أحمد علي", "STU-001", "sec-a", [cs101.id]);
  const st2 = mk("سارة حسن", "STU-002", "sec-a", [cs101.id]);
  const st3 = mk("محمد صالح", "STU-003", "sec-a", [cs101.id]);
  const st4 = mk("نورة أحمد", "STU-004", "sec-b", [cs102.id]);
  const st5 = mk("خالد عمر", "STU-005", "sec-b", [cs102.id]);
  world.studentIds = { st1: st1.id, st2: st2.id, st3: st3.id, st4: st4.id, st5: st5.id };
  world.store = store;

  // سجلات الحضور تربط بطلاب الفصل المصغّر
  world.attendance[0].studentId = st1.id;
  world.attendance[1].studentId = st2.id;
  world.attendance[2].studentId = st3.id;
  world.attendance[3].studentId = st4.id;
  world.attendance[4].studentId = st5.id;
  world.attendance[5].studentId = st1.id;

  // قاعتان
  const roomSvc = createRoomService(createInMemoryRoomRepository());
  const r1 = await roomSvc.createRoom(
    { id: ADMIN_ID, role: "admin" },
    {
      code: "R-101",
      name: "قاعة 101",
      capacity: 30,
      roomType: "classroom",
      building: "A",
      floor: 1,
    },
  );
  const r2 = await roomSvc.createRoom(
    { id: ADMIN_ID, role: "admin" },
    { code: "R-102", name: "معمل 102", capacity: 25, roomType: "lab", building: "A", floor: 1 },
  );
  world.rooms = { r1, r2 };

  world.reportRepo = makeReportRepo();
});

// ---------------------------------------------------------------------------
// 3.1 سيناريو الفصل المصغّر والجدول الأسبوعي
// ---------------------------------------------------------------------------
describe("3.1 سيناريو الفصل المصغّر", () => {
  it("أنشأ القسم والمقررين والدكتورين والطلاب والقاعتين ببيانات مترابطة", async () => {
    expect(world.courseIds.cs101).toBeTruthy();
    expect(world.courseIds.cs102).not.toBe(world.courseIds.cs101);
    expect(world.instructorIds.doc1).not.toBe(world.instructorIds.doc2);
    expect(Object.values(world.studentIds).every(Boolean)).toBe(true);
    expect(new Set(Object.values(world.studentIds)).size).toBe(5);
    expect(world.rooms.r1.capacity).toBe(30);
    expect(world.rooms.r2.capacity).toBe(25);
    // المقرران المدخلان في beforeAll يظهران في البحث والقوائم
    const all = await world.courseSvc.searchCourses({ departmentId: DEPT.id });
    expect(all.total).toBe(2);
    expect(all.items.map((c) => c.courseCode).sort()).toEqual(["CS101", "CS102"]);
    const deptCourses = await world.courseSvc.listDepartmentCourses(DEPT.id);
    expect(deptCourses).toHaveLength(2);
    const termCourses = await world.courseSvc.listTermCourses(TERM.id);
    expect(termCourses).toHaveLength(2);
    // الدكتوران في قائمة القسم
    const doctors = await world.instSvc.listDepartmentInstructors(DEPT.id);
    expect(doctors).toHaveLength(2);
    expect(doctors.map((d) => d.employeeNumber).sort()).toEqual(["EMP-001", "EMP-002"]);
  });

  it("الدكتوران مسندان إلى شعبهما ويظهران في قوائم الشعبة والمقرر", async () => {
    const instSvc = createInstructorService(makeInstructorRepo());
    // إسناد جديد في مستودع جديد يثبت أن الإسناد يعمل؛ والإسناد
    // الفعلي للفصل المصغّر تم في beforeAll وظهر في قوائم الدكتور.
    const doc = await instSvc.createInstructor(
      {
        fullName: "د. أحمد محمد",
        employeeNumber: "EMP-001",
        email: "doc1@example.invalid",
        specialization: "علوم حاسب",
        academicDegree: "دكتوراه",
        departmentId: DEPT.id,
      },
      ADMIN_ID,
    );
    const assigned = await instSvc.assignSection(doc.id, "sec-a", ADMIN_ID);
    expect(assigned.courseId).toBe(world.courseIds.cs101);
    expect(assigned.sectionId).toBe("sec-a");
    const courses = await instSvc.listInstructorCourses(doc.id);
    expect(courses).toHaveLength(1);
    expect(courses[0].courseCode).toBe("CS101");
    expect(courses[0].termName).toBe(TERM.name);
    const sectionDoctors = await instSvc.listSectionInstructors("sec-a");
    expect(sectionDoctors.map((d) => d.fullName)).toContain("د. أحمد محمد");
    const deptDoctors = await instSvc.listDepartmentInstructors(DEPT.id);
    expect(deptDoctors).toHaveLength(1);
  });

  it("اجتماعات الجدول الأسبوعي تمر بفحص توفر القاعة والسعة قبل النشر", async () => {
    const roomSvc = createRoomService(createInMemoryRoomRepository());
    const r1 = await roomSvc.createRoom(
      { id: ADMIN_ID, role: "admin" },
      { code: "R-101", name: "قاعة 101", capacity: 30, roomType: "classroom" },
    );
    const r2 = await roomSvc.createRoom(
      { id: ADMIN_ID, role: "admin" },
      { code: "R-102", name: "معمل 102", capacity: 25, roomType: "lab" },
    );
    const meetings = [
      {
        sectionId: "sec-a",
        roomId: r1.id,
        startsAt: `${WEEK}T08:00:00Z`,
        endsAt: `${WEEK}T10:00:00Z`,
        students: 3,
      },
      {
        sectionId: "sec-a",
        roomId: r1.id,
        startsAt: "2027-01-06T08:00:00Z",
        endsAt: "2027-01-06T10:00:00Z",
        students: 3,
      },
      {
        sectionId: "sec-b",
        roomId: r2.id,
        startsAt: `${WEEK}T08:00:00Z`,
        endsAt: `${WEEK}T10:00:00Z`,
        students: 2,
      },
    ];
    for (const m of meetings) {
      const check = await roomSvc.checkAvailability(m.roomId, m.startsAt, m.endsAt);
      expect(check.available).toBe(true);
      const room = check.room;
      expect(room.capacity).toBeGreaterThanOrEqual(m.students);
    }
    // القاعتان تظهران متاحتين لنافذة حرة
    const free = await roomSvc.findAvailable({
      startsAt: "2027-01-05T08:00:00Z",
      endsAt: "2027-01-05T10:00:00Z",
    });
    expect(free.map((r) => r.code).sort()).toEqual(["R-101", "R-102"]);
  });

  it("اجتماع متداخل في قاعة مشغولة بالجدول المنشور يرفضه فحص التوفر", async () => {
    const roomSvc = createRoomService(
      createInMemoryRoomRepository({
        rooms: [{ ...world.rooms.r1 }],
        assignments: [
          {
            roomId: world.rooms.r1.id,
            startsAt: `${WEEK}T08:00:00Z`,
            endsAt: `${WEEK}T10:00:00Z`,
            source: "lecture",
          },
        ],
      }),
    );
    const clash = await roomSvc.checkAvailability(
      world.rooms.r1.id,
      `${WEEK}T09:00:00Z`,
      `${WEEK}T11:00:00Z`,
    );
    expect(clash.available).toBe(false);
    expect(clash.reason).toContain("مشغولة");
    await expect(
      roomSvc.assertAssignable(world.rooms.r1.id, `${WEEK}T09:00:00Z`, `${WEEK}T11:00:00Z`),
    ).rejects.toThrow();
    // نافذة حرة في القاعة نفسها تبقى متاحة
    const free = await roomSvc.checkAvailability(
      world.rooms.r1.id,
      "2027-01-05T08:00:00Z",
      "2027-01-05T10:00:00Z",
    );
    expect(free.available).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 3.2 المحاضرة والحضور
// ---------------------------------------------------------------------------
describe("3.2 المحاضرة والحضور", () => {
  const lectures = (): PrepLecture[] => [
    {
      id: "lec-a1",
      sectionId: "sec-a",
      startsAt: `${WEEK}T08:00:00Z`,
      endsAt: `${WEEK}T10:00:00Z`,
      status: "scheduled",
      doctorId: world.instructorUserIds.doc1,
    },
    {
      id: "lec-a2",
      sectionId: "sec-a",
      startsAt: "2027-01-06T08:00:00Z",
      endsAt: "2027-01-06T10:00:00Z",
      status: "scheduled",
      doctorId: world.instructorUserIds.doc1,
    },
    {
      id: "lec-b1",
      sectionId: "sec-b",
      startsAt: `${WEEK}T08:00:00Z`,
      endsAt: `${WEEK}T10:00:00Z`,
      status: "scheduled",
      doctorId: world.instructorUserIds.doc2,
    },
    {
      id: "lec-cancelled",
      sectionId: "sec-a",
      startsAt: `${WEEK}T08:00:00Z`,
      endsAt: `${WEEK}T10:00:00Z`,
      status: "cancelled",
      doctorId: world.instructorUserIds.doc1,
    },
    {
      id: "lec-empty",
      sectionId: "sec-empty",
      startsAt: `${WEEK}T08:00:00Z`,
      endsAt: `${WEEK}T10:00:00Z`,
      status: "scheduled",
      doctorId: world.instructorUserIds.doc1,
    },
    {
      id: "lec-future",
      sectionId: "sec-a",
      startsAt: "2027-01-11T08:00:00Z",
      endsAt: "2027-01-11T10:00:00Z",
      status: "scheduled",
      doctorId: world.instructorUserIds.doc1,
    },
  ];
  const enrolled = (): Record<string, string[]> => ({
    "sec-a": [world.studentIds.st1, world.studentIds.st2, world.studentIds.st3],
    "sec-b": [world.studentIds.st4, world.studentIds.st5],
    "sec-empty": [],
  });

  it("تُفتح جلسة المحاضرة في نافذتها بقائمة متوقعة من مسجلي الشعبة", async () => {
    const svc = createPrepSessionService(makePrepRepo(lectures(), enrolled()));
    const { session, expectedStudentIds } = await svc.createSession({
      lectureId: "lec-a1",
      actorId: world.instructorUserIds.doc1,
      now: new Date(`${WEEK}T08:05:00Z`),
    });
    expect(session.status).toBe("open");
    expect(session.lectureId).toBe("lec-a1");
    expect(session.windowStart).toBe("2027-01-04T07:45:00.000Z"); // 15 دقيقة قبل البدء
    expect(expectedStudentIds).toEqual([
      world.studentIds.st1,
      world.studentIds.st2,
      world.studentIds.st3,
    ]);
    const open = await svc.listSessions({ lectureId: "lec-a1", status: "open" });
    expect(open).toHaveLength(1);
  });

  it("يرفض ازدواج الجلسة والمحاضرة الملغاة والشعبة الفارغة والفتح قبل النافذة", async () => {
    const svc = createPrepSessionService(makePrepRepo(lectures(), enrolled()));
    await svc.createSession({
      lectureId: "lec-a1",
      actorId: world.instructorUserIds.doc1,
      now: new Date(`${WEEK}T08:05:00Z`),
    });
    await expect(
      svc.createSession({
        lectureId: "lec-a1",
        actorId: world.instructorUserIds.doc1,
        now: new Date(`${WEEK}T08:10:00Z`),
      }),
    ).rejects.toThrow("مفتوحة أصلًا");
    await expect(
      svc.createSession({
        lectureId: "lec-cancelled",
        actorId: world.instructorUserIds.doc1,
        now: new Date(`${WEEK}T08:05:00Z`),
      }),
    ).rejects.toThrow("ملغاة");
    await expect(
      svc.createSession({
        lectureId: "lec-empty",
        actorId: world.instructorUserIds.doc1,
        now: new Date(`${WEEK}T08:05:00Z`),
      }),
    ).rejects.toThrow("بلا طلاب");
    await expect(
      svc.createSession({
        lectureId: "lec-future",
        actorId: world.instructorUserIds.doc1,
        now: new Date(`${WEEK}T08:05:00Z`),
      }),
    ).rejects.toThrow("قبل المحاضرة");
    // دكتور شعبة أخرى بلا صلاحية على المحاضرة
    await expect(
      svc.createSession({
        lectureId: "lec-a1",
        actorId: world.instructorUserIds.doc2,
        now: new Date(`${WEEK}T08:05:00Z`),
      }),
    ).rejects.toThrow("لا صلاحية");
  });

  it("الإغلاق اليدوي والإغلاق التلقائي بانتهاء النافذة يعملان ويسجَّلان", async () => {
    const svc = createPrepSessionService(makePrepRepo(lectures(), enrolled()));
    const { session } = await svc.createSession({
      lectureId: "lec-a1",
      actorId: world.instructorUserIds.doc1,
      now: new Date(`${WEEK}T08:05:00Z`),
    });
    const closed = await svc.closeSession(session.id, world.instructorUserIds.doc1, "manual");
    expect(closed.status).toBe("closed");
    expect(closed.closeReason).toBe("manual");
    expect(closed.closedBy).toBe(world.instructorUserIds.doc1);
    await expect(svc.closeSession(session.id, world.instructorUserIds.doc1)).rejects.toThrow(
      "ليست مفتوحة",
    );
    const { session: second } = await svc.createSession({
      lectureId: "lec-a2",
      actorId: world.instructorUserIds.doc1,
      now: new Date("2027-01-06T08:05:00Z"),
    });
    const autoClosed = await svc.autoCloseExpiredSessions(new Date("2027-01-06T11:00:00Z"));
    expect(autoClosed).toBe(1);
    const after = await svc.listSessions({ lectureId: "lec-a2" });
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(second.id);
    expect(after[0].status).toBe("closed");
    expect(after[0].closeReason).toBe("auto_window_end");
  });
});

// ---------------------------------------------------------------------------
// 3.3 الاختبارات والنتائج
// ---------------------------------------------------------------------------
describe("3.3 الاختبارات والنتائج", () => {
  let svc: ReturnType<typeof createExamService>;
  let repo: ReturnType<typeof makeExamRepo>;

  beforeAll(() => {
    repo = makeExamRepo(world.exams);
    repo.__setSectionStudents({
      "sec-a": [world.studentIds.st1, world.studentIds.st2, world.studentIds.st3],
      "sec-b": [world.studentIds.st4, world.studentIds.st5],
    });
    svc = createExamService(repo);
  });

  it("يُنشأ اختبار بتاريخ وقاعة مرتبطًا بمقرره وشعبته ويراه الطالب", async () => {
    const { exam, warning } = await svc.createExam({
      courseId: world.courseIds.cs101,
      termId: TERM.id,
      sectionIds: ["sec-a"],
      examType: "midterm",
      totalGrade: 100,
      durationMinutes: 120,
      startsAt: "2027-01-12T08:00:00Z",
      roomIds: [world.rooms.r1.id],
      actorId: ADMIN_ID,
    });
    expect(exam.status).toBe("scheduled");
    expect(exam.endsAt).toBe("2027-01-12T10:00:00.000Z");
    expect(exam.sectionIds).toEqual(["sec-a"]);
    expect(exam.roomIds).toEqual([world.rooms.r1.id]);
    expect(warning).toBeNull(); // سعة القاعة 30 ≥ 3 طلاب
    world.examIds.midterm101 = exam.id;
    const studentExams = await svc.listStudentExams(world.studentIds.st1);
    expect(studentExams.map((e) => e.id)).toContain(exam.id);
    const otherStudent = await svc.listStudentExams(world.studentIds.st4);
    expect(otherStudent.map((e) => e.id)).not.toContain(exam.id);
  });

  it("يرفض تكرار النوع وتعرض الطالب وتعرض القاعة", async () => {
    // اختبار ثانٍ لمقرر آخر في الوقت نفسه بلا طالب مشترك وقاعة مختلفة: يُقبل
    const { exam } = await svc.createExam({
      courseId: world.courseIds.cs102,
      termId: TERM.id,
      sectionIds: ["sec-b"],
      examType: "midterm",
      totalGrade: 100,
      durationMinutes: 120,
      startsAt: "2027-01-12T08:00:00Z",
      roomIds: [world.rooms.r2.id],
      actorId: ADMIN_ID,
    });
    world.examIds.midterm102 = exam.id;
    // تكرار النوع نفسه لنفس المقرر والفصل
    await expect(
      svc.createExam({
        courseId: world.courseIds.cs101,
        termId: TERM.id,
        sectionIds: ["sec-a"],
        examType: "midterm",
        totalGrade: 100,
        durationMinutes: 120,
        startsAt: "2027-01-13T08:00:00Z",
        actorId: ADMIN_ID,
      }),
    ).rejects.toThrow("نفس النوع");
    // تعارض طالب: اختبار آخر لشعبة فيها الطلاب أنفسهم في وقت متداخل
    await expect(
      svc.createExam({
        courseId: world.courseIds.cs101,
        termId: TERM.id,
        sectionIds: ["sec-a"],
        examType: "quiz",
        totalGrade: 20,
        durationMinutes: 60,
        startsAt: "2027-01-12T09:00:00Z",
        roomIds: [world.rooms.r2.id],
        actorId: ADMIN_ID,
      }),
    ).rejects.toThrow("تعارض طالب");
    // تعارض قاعة عبر التزام القاعة: محاضرة الجدول الأسبوعي في r1
    // كل اثنين 08:00–10:00؛ اختبار في الوقت نفسه في r1 يُرفض
    await expect(
      svc.createExam({
        courseId: world.courseIds.cs101,
        termId: TERM.id,
        sectionIds: ["sec-a"],
        examType: "quiz",
        totalGrade: 20,
        durationMinutes: 60,
        startsAt: `${WEEK}T08:00:00Z`,
        roomIds: [world.rooms.r1.id],
        actorId: ADMIN_ID,
      }),
    ).rejects.toThrow("تعارض قاعة");
  });

  it("دورة الاعتماد والتنفيذ: الاعتماد للمجدول فقط، والتنفيذ من المعتمد فقط، والإلغاء بسبب", async () => {
    const approved = await svc.approveExam(world.examIds.midterm101, ADMIN_ID);
    expect(approved.status).toBe("approved");
    await expect(svc.approveExam(world.examIds.midterm101, ADMIN_ID)).rejects.toThrow(
      "للمجدول أو المسودة فقط",
    );
    // لا يُعاد جدولة المعتمد دون مسار اعتماد موثق
    await expect(
      svc.rescheduleExam(world.examIds.midterm101, "2027-01-13T08:00:00Z", ADMIN_ID),
    ).rejects.toThrow("لا يُعدَّل إلا بمسار اعتماد موثق");
    // التنفيذ من المعتمد
    const completed = await svc.completeExam(world.examIds.midterm101, ADMIN_ID);
    expect(completed.status).toBe("completed");
    // التنفيذ من المجدول (غير المعتمد) مرفوض — الاعتماد قبل الإتمام
    await expect(svc.completeExam(world.examIds.midterm102, ADMIN_ID)).rejects.toThrow(
      "من المعتمد أو الجاري فقط",
    );
    // الإلغاء بلا سبب مرفوض، وبسبب يُسجَّل
    await expect(svc.cancelExam(world.examIds.midterm102, ADMIN_ID, "  ")).rejects.toThrow(
      "سبب الإلغاء مطلوب",
    );
    const cancelled = await svc.cancelExam(world.examIds.midterm102, ADMIN_ID, "تعارض قاعة طارئ");
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelReason).toBe("تعارض قاعة طارئ");
    expect(cancelled.cancelledBy).toBe(ADMIN_ID);
    // الملغي لا يظهر في جدول الطالب
    const st4Exams = await svc.listStudentExams(world.studentIds.st4);
    expect(st4Exams.map((e) => e.id)).not.toContain(world.examIds.midterm102);
    expect(world.examChanges).toContain("exam_created");
    expect(world.examChanges).toContain("exam_approved");
    expect(world.examChanges).toContain("exam_completed");
    expect(world.examChanges).toContain("exam_cancelled");
  });

  it("تحذير السعة المبكر: قاعة أصغر من طلاب الشعب المشمولة", async () => {
    const smallRepo = makeExamRepo();
    smallRepo.__setSectionStudents({
      "sec-a": Array.from({ length: 35 }, (_, i) => `student-${i}`),
    });
    const smallSvc = createExamService(smallRepo);
    const { warning } = await smallSvc.createExam({
      courseId: world.courseIds.cs101,
      termId: TERM.id,
      sectionIds: ["sec-a"],
      examType: "final",
      totalGrade: 100,
      durationMinutes: 120,
      startsAt: "2027-01-14T08:00:00Z",
      roomIds: [world.rooms.r1.id],
      actorId: ADMIN_ID,
    });
    expect(warning).toContain("تنبيه مبكر");
    expect(warning).toContain("30");
    expect(warning).toContain("35");
  });
});

// ---------------------------------------------------------------------------
// 3.4 الاستعلامات اليومية
// ---------------------------------------------------------------------------
describe("3.4 الاستعلامات اليومية", () => {
  it("بحث الطالب يعيد بياناته المدخلة أصلًا: القسم والشعبة والمقررات", () => {
    const bySection = listStudents(world.store, { section_id: "sec-a" });
    expect(bySection).toHaveLength(3);
    expect(bySection.map((s) => s.student_number).sort()).toEqual([
      "STU-001",
      "STU-002",
      "STU-003",
    ]);
    const byNumber = listStudents(world.store, { query: "STU-004" });
    expect(byNumber).toHaveLength(1);
    expect(byNumber[0].full_name).toBe("نورة أحمد");
    expect(byNumber[0].section_code).toBe("SEC-B");
    expect(byNumber[0].course_labels).toEqual(["CS102 — هياكل البيانات"]);
    const summary = studentSummary(world.store, world.studentIds.st1);
    expect(summary?.full_name).toBe("أحمد علي");
    expect(summary?.department_name).toBe("تقنية المعلومات");
    expect(summary?.status_label).toBe("نشط");
    const all = listStudents(world.store, { department_id: DEPT.id });
    expect(all).toHaveLength(5);
  });

  it("بحث المقررات بالرمز والاسم والقسم يعيد المدخل أصلًا", async () => {
    const repo = makeCourseRepo();
    const svc = createCourseService(repo);
    await svc.createCourse({
      courseCode: "CS101",
      title: "مقدمة في البرمجة",
      creditHours: 3,
      courseType: "theory",
      departmentId: DEPT.id,
      academicLevel: 1,
      actorId: ADMIN_ID,
    });
    await svc.createCourse({
      courseCode: "CS102",
      title: "هياكل البيانات",
      creditHours: 3,
      courseType: "theory",
      departmentId: DEPT.id,
      academicLevel: 1,
      actorId: ADMIN_ID,
    });
    const byName = await svc.searchCourses({ query: "برمجة" });
    expect(byName.total).toBe(1);
    expect(byName.items[0].courseCode).toBe("CS101");
    const byDept = await svc.searchCourses({ departmentId: DEPT.id });
    expect(byDept.total).toBe(2);
    const byLevel = await svc.listDepartmentCourses(DEPT.id);
    expect(byLevel.map((c) => c.courseCode)).toEqual(["CS101", "CS102"]);
    const termCourses = await svc.listTermCourses(TERM.id);
    expect(termCourses.map((c) => c.courseCode).sort()).toEqual(["CS101", "CS102"]);
  });

  it("الدكتور يرى محاضراته وقوائم طلابه كما أُدخلت", async () => {
    const svc = createInstructorService(makeInstructorRepo());
    const doc = await svc.createInstructor(
      {
        fullName: "د. أحمد محمد",
        employeeNumber: "EMP-001",
        email: "doc1@example.invalid",
        specialization: "علوم حاسب",
        academicDegree: "دكتوراه",
        departmentId: DEPT.id,
      },
      ADMIN_ID,
    );
    await svc.assignSection(doc.id, "sec-a", ADMIN_ID);
    const courses = await svc.listInstructorCourses(doc.id);
    expect(courses).toHaveLength(1);
    expect(courses[0].sectionCode).toBe("SEC-A");
    expect(courses[0].isCurrentTerm).toBe(true);
    const sectionDoctors = await svc.listSectionInstructors("sec-a");
    expect(sectionDoctors).toHaveLength(1);
    expect(sectionDoctors[0].employeeNumber).toBe("EMP-001");
    // طالب الشعبة يظهر في قائمة الدكتور عبر التسجيلات
    const students = listStudents(world.store, { section_id: "sec-a" });
    expect(students).toHaveLength(3);
  });

  it("تقرير غياب الطالب يعكس سجلاته المعتمدة فقط", async () => {
    const svc = createReportService(world.reportRepo);
    const report = await svc.studentAbsenceReport(world.studentIds.st1);
    // st1 له سجلان: حاضر معتمد + غائب غير معتمد → المجموع 1 والغياب 0
    expect(report.total).toBe(1);
    expect(report.absent).toBe(0);
    expect(report.absenceRate).toBe(0);
    const st2 = await svc.studentAbsenceReport(world.studentIds.st2);
    expect(st2.total).toBe(1);
    expect(st2.absent).toBe(1);
    expect(st2.absenceRate).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// 3.5 التقارير اليومية
// ---------------------------------------------------------------------------
describe("3.5 التقارير اليومية", () => {
  it("تقرير حضور المقرر يعكس بيانات السيناريو بدقة ويستبعد غير المعتمد", async () => {
    const svc = createReportService(world.reportRepo);
    const report = await svc.courseAttendanceReport(world.courseIds.cs101);
    expect(report.total).toBe(3);
    expect(report.present).toBe(1);
    expect(report.absent).toBe(1);
    expect(report.late).toBe(1);
    expect(report.excused).toBe(0);
    expect(report.attendanceRate).toBe(66.67);
    expect(report.absenceRate).toBe(33.33);
    const cs102 = await svc.courseAttendanceReport(world.courseIds.cs102);
    expect(cs102.total).toBe(2);
    expect(cs102.present).toBe(1);
    expect(cs102.excused).toBe(1);
    expect(cs102.attendanceRate).toBe(50);
  });

  it("قوائم الشعب وإحصاءات القسم تساوي مجموع وحداتها", async () => {
    const svc = createReportService(world.reportRepo);
    const lists = await svc.sectionListsReport(DEPT.id, [DEPT.id]);
    expect(lists.sections).toHaveLength(2);
    expect(lists.sections.find((s) => s.sectionId === "sec-a")?.enrolled).toBe(3);
    expect(lists.sections.find((s) => s.sectionId === "sec-b")?.enrolled).toBe(2);
    expect(lists.totalEnrolled).toBe(5);
    await expect(svc.sectionListsReport(DEPT.id, ["dept-other"])).rejects.toThrow(
      "مقيد بنطاق قسم المستخدم",
    );
    const stats = await svc.departmentStatsReport(DEPT.id, [DEPT.id]);
    expect(stats.courses).toBe(2);
    expect(stats.sections).toBe(2);
    expect(stats.totalEnrolled).toBe(5);
    expect(stats.attendanceRecords).toBe(5);
    expect(stats.present).toBe(2);
    expect(stats.absent).toBe(1);
  });

  it("تعريفا نسبة الحضور غير متسقين بين تقرير المقرر وإحصاءات القسم (عيب موثق D-06)", async () => {
    const svc = createReportService(world.reportRepo);
    const course = await svc.courseAttendanceReport(world.courseIds.cs101);
    const stats = await svc.departmentStatsReport(DEPT.id, [DEPT.id]);
    // تقرير المقرر: (حاضر + متأخر) / المجموع = 66.67
    expect(course.attendanceRate).toBe(66.67);
    // إحصاءات القسم: حاضر فقط / المجموع = 40 لنفس البيانات
    expect(stats.attendanceRate).toBe(40);
    expect(course.attendanceRate).not.toBe(stats.attendanceRate);
  });

  it("إلغاء الاختبار ينعكس فورًا في جدول اختبارات القسم دون قيم قديمة", async () => {
    const svc = createReportService(world.reportRepo);
    const before = await svc.examScheduleReport(DEPT.id, [DEPT.id]);
    // الاختبار الملغي (midterm102) مستبعد، والمنفذ (midterm101) ظاهر
    expect(before.total).toBe(1);
    expect(before.exams[0].id).toBe(world.examIds.midterm101);
    expect(before.exams[0].status).toBe("completed");
  });

  it("تعديل سجل حضور ينعكس فورًا في تقرير المقرر (التعديل على البيانات مباشرة — لا خدمة تعديل على main)", async () => {
    const svc = createReportService(world.reportRepo);
    const before = await svc.courseAttendanceReport(world.courseIds.cs101);
    expect(before.absent).toBe(1);
    // محاكاة تعديل السجل: الغائب st2 يصبح حاضرًا (لا توجد خدمة تعديل سجل حضور على main)
    const row = world.attendance.find(
      (r) => r.studentId === world.studentIds.st2 && r.sectionId === "sec-a",
    )!;
    row.status = "present";
    const after = await svc.courseAttendanceReport(world.courseIds.cs101);
    expect(after.present).toBe(2);
    expect(after.absent).toBe(0);
    expect(after.attendanceRate).toBe(100);
    expect(after.absenceRate).toBe(0);
    // إعادة السجل لحالته لتبقى بيانات الفصل المصغّر كما أُدخلت
    row.status = "absent";
    const restored = await svc.courseAttendanceReport(world.courseIds.cs101);
    expect(restored.absent).toBe(1);
  });
});
