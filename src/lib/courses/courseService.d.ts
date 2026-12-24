declare module "@/lib/courses/courseService.mjs" {
  export class CourseValidationError extends Error {
    fieldErrors: Record<string, string>;
  }
  export function createCourseStore(seed?: {
    courses?: unknown[];
    departments?: unknown[];
    sections?: unknown[];
  }): unknown;
  export function listCourses(store: unknown, filters?: Record<string, unknown>): unknown[];
  export function createCourse(
    store: unknown,
    input: Record<string, unknown>,
    actor?: string,
  ): Record<string, unknown>;
  export function updateCourse(
    store: unknown,
    courseId: string,
    input: Record<string, unknown>,
    actor?: string,
  ): Record<string, unknown>;
  export function getCourseSummary(store: unknown, courseId: string): Record<string, unknown>;
  export function setCourseStatus(
    store: unknown,
    courseId: string,
    status: string,
    options?: { actor?: string; role?: string; confirmed?: boolean },
  ): Record<string, unknown>;
}
