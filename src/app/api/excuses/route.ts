import { createExcuseSubmitHandler, createExcusesListHandler } from "@/lib/excuses/excuseRoutes";

/** /api/excuses — قائمة مراجعة بنطاق القسم، وتقديم عذر موثق بمرفق. */
export const GET = createExcusesListHandler();
export const POST = createExcuseSubmitHandler();
