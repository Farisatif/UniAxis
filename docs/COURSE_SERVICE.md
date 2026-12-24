# توثيق خدمة المقررات (CourseService)

تقع خدمة المقررات في `src/services/course.service.ts` وتوفر طبقة الأعمال الخاصة بإدارة المقررات الدراسية في منصة **UniAxis**.

## الواجهات الرئيسية (Methods)

| الدالة                                                                    | الوصف                                                                                         | المدخلات                                  | المخرجات                      |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------- |
| `createCourse(input)`                                                     | إنشاء مقرر جديد مع فرض تفرد الرمز وصحة المستوى والساعات.                                      | `CreateCourseInput`                       | `Course`                      |
| `updateCourse(courseId, input)`                                           | تعديل بيانات المقرر أو نقله بين الأقسام مع تسجيل التعديلات في سجل التدقيق.                    | `courseId`, `UpdateCourseInput`           | `Course`                      |
| `changeCourseStatus(courseId, newStatus, performedBy)`                    | تغيير حالة المقرر (`ACTIVE` / `SUSPENDED` / `ARCHIVED`) وإرجاع أثر التغيير على الشعب القائمة. | `courseId`, `CourseStatus`, `performedBy` | `CourseStatusImpact`          |
| `canOpenSection(courseId)`                                                | التحقق من السماح بفتح شعب جديدة للمقرر (يُسمح فقط لـ `ACTIVE`).                                | `courseId`                                | `boolean`                     |
| `deleteOrDeactivateCourse(courseId, performedBy)`                         | حذف المقرر إذا لم توجد شعب/سجلات مرتبطة، وإلا تحويله إلى `ARCHIVED`.                          | `courseId`, `performedBy`                 | `{ deleted, course, reason }` |
| `queryCourses(filters)`                                                   | البحث بالرمز/الاسم والتصفية حسب القسم والمستوى والحالة والفصل مع ترقيم الصفحات.               | `CourseQueryFilters`                      | `PaginatedCoursesResult`      |
| `getDepartmentCurriculumCourses(departmentId, includeServiceDepartments)` | قائمة مقررات قسم كاملة مرتبة بالمستوى الدراسي.                                                | `departmentId`, `boolean`                 | `Course[]`                    |
| `getCoursesForTerm(termId, onlyActive)`                                   | قائمة مقررات فصل دراسي لاستخدام خدمة الشعب.                                                   | `termId`, `boolean`                       | `Course[]`                    |
| `getCourseDetails(courseId)`                                              | تفاصيل المقرر مع المتطلبات والأقسام المستفيدة وسجل التدقيق.                                   | `courseId`                                | `CourseDetails`               |
