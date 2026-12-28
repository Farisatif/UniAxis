/**
 * مستودع بيانات موارد الواجهة البرمجية — مهمة «إنشاء API Endpoints».
 *
 * تنفيذان لواجهة واحدة:
 * - SupabaseResourceRepository: التنفيذ الحي — عميل service_role الخادمي
 *   نفسه المستعمل في لوحة السكرتارية وتسجيل الدخول (getAdminClient)،
 *   بقائمة أعمدة بيضاء من تعريف المورد، وترجمة أخطاء قاعدة البيانات
 *   إلى أخطاء التطبيق الموحدة (تكرار ← 409، مرجع غير موجود ← 422،
 *   صف غير موجود ← null ليتولى المعالج 404).
 * - InMemoryResourceRepository: للاختبارات وإثبات CRUD دون قاعدة حية.
 *
 * الصفوف تُعاد وتُستقبل بأسماء حقول الواجهة (SRS)؛ ترجمة أسماء
 * الأعمدة الفعلية (courses.code/name) تحدث هنا فقط.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, conflict, validationError } from "@/lib/errors/app-error";
import { getAdminClient } from "@/lib/supabase/admin";
import type { ResourceSpec } from "./resources";

export type ResourceRow = Record<string, unknown> & { id: string };

export interface ResourceRepository {
  list(): Promise<ResourceRow[]>;
  getById(id: string): Promise<ResourceRow | null>;
  insert(values: Record<string, unknown>): Promise<ResourceRow>;
  update(id: string, values: Record<string, unknown>): Promise<ResourceRow | null>;
  remove(id: string): Promise<boolean>;
}

/** ترجمة صف الجدول (أسماء أعمدة) إلى صف الواجهة (أسماء SRS). */
function toApiRow(spec: ResourceSpec, row: Record<string, unknown>): ResourceRow {
  const out: Record<string, unknown> = { id: row.id };
  for (const field of spec.fields) {
    const column = field.column ?? field.name;
    if (column in row) out[field.name] = row[column];
  }
  return out as ResourceRow;
}

/** ترجمة قيم الواجهة إلى قيم أعمدة الجدول. */
function toDbValues(spec: ResourceSpec, values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of spec.fields) {
    if (field.name in values) out[field.column ?? field.name] = values[field.name];
  }
  return out;
}

function isMissingColumn(error: PostgrestLikeError): boolean {
  return error.code === "42703" || error.code === "PGRST204";
}

interface PostgrestLikeError {
  code?: string;
  message?: string;
}

/** ترجمة خطأ قاعدة البيانات إلى خطأ تطبيق موحد بلا تفاصيل داخلية. */
function mapDbError(spec: ResourceSpec, error: PostgrestLikeError): AppError {
  if (error.code === "23505") {
    return conflict(`قيمة مكررة: يوجد ${spec.label} مسجل بالقيمة نفسها.`);
  }
  if (error.code === "23503") {
    return validationError([
      {
        field: "reference",
        code: "REFERENCE_NOT_FOUND",
        message: "أحد المراجع المرسلة (قسم/مقرر/مستخدم) غير موجود.",
      },
    ]);
  }
  if (error.code === "22P02") {
    return validationError([
      { field: "id", code: "INVALID_FORMAT", message: "صيغة المعرف غير صحيحة." },
    ]);
  }
  return new AppError("INTERNAL_ERROR", { cause: error });
}

export class SupabaseResourceRepository implements ResourceRepository {
  constructor(
    private readonly spec: ResourceSpec,
    private readonly client: () => SupabaseClient = getAdminClient,
  ) {}

  private columns(coreOnly = false): string {
    const fields = coreOnly ? this.spec.fields.filter((f) => !f.optionalColumn) : this.spec.fields;
    return ["id", ...fields.map((f) => f.column ?? f.name)].join(", ");
  }

  private get hasOptional(): boolean {
    return this.spec.fields.some((f) => f.optionalColumn);
  }

  async list(): Promise<ResourceRow[]> {
    let { data, error } = await this.client().from(this.spec.table).select(this.columns());
    if (error && this.hasOptional && isMissingColumn(error)) {
      ({ data, error } = await this.client().from(this.spec.table).select(this.columns(true)));
    }
    if (error) throw mapDbError(this.spec, error);
    return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) =>
      toApiRow(this.spec, row),
    );
  }

  async getById(id: string): Promise<ResourceRow | null> {
    let { data, error } = await this.client()
      .from(this.spec.table)
      .select(this.columns())
      .eq("id", id)
      .maybeSingle();
    if (error && this.hasOptional && isMissingColumn(error)) {
      ({ data, error } = await this.client()
        .from(this.spec.table)
        .select(this.columns(true))
        .eq("id", id)
        .maybeSingle());
    }
    if (error) throw mapDbError(this.spec, error);
    return data ? toApiRow(this.spec, data as unknown as Record<string, unknown>) : null;
  }

  async insert(values: Record<string, unknown>): Promise<ResourceRow> {
    let { data, error } = await this.client()
      .from(this.spec.table)
      .insert(toDbValues(this.spec, values))
      .select(this.columns())
      .single();
    if (error && this.hasOptional && isMissingColumn(error)) {
      const core = { ...values };
      for (const f of this.spec.fields) if (f.optionalColumn) delete core[f.name];
      ({ data, error } = await this.client()
        .from(this.spec.table)
        .insert(toDbValues(this.spec, core))
        .select(this.columns(true))
        .single());
    }
    if (error) throw mapDbError(this.spec, error);
    return toApiRow(this.spec, data as unknown as Record<string, unknown>);
  }

  async update(id: string, values: Record<string, unknown>): Promise<ResourceRow | null> {
    let { data, error } = await this.client()
      .from(this.spec.table)
      .update(toDbValues(this.spec, values))
      .eq("id", id)
      .select(this.columns())
      .maybeSingle();
    if (error && this.hasOptional && isMissingColumn(error)) {
      const core = { ...values };
      for (const f of this.spec.fields) if (f.optionalColumn) delete core[f.name];
      ({ data, error } = await this.client()
        .from(this.spec.table)
        .update(toDbValues(this.spec, core))
        .eq("id", id)
        .select(this.columns(true))
        .maybeSingle());
    }
    if (error) throw mapDbError(this.spec, error);
    return data ? toApiRow(this.spec, data as unknown as Record<string, unknown>) : null;
  }

  async remove(id: string): Promise<boolean> {
    const { data, error } = await this.client()
      .from(this.spec.table)
      .delete()
      .eq("id", id)
      .select("id");
    if (error) throw mapDbError(this.spec, error);
    return Array.isArray(data) && data.length > 0;
  }
}

/** مستودع ذاكرة للاختبارات — يطبق تفرّد الحقول المطلوبة كقاعدة البيانات. */
export class InMemoryResourceRepository implements ResourceRepository {
  private rows = new Map<string, ResourceRow>();
  private seq = 0;

  constructor(
    private readonly spec: ResourceSpec,
    seed: ResourceRow[] = [],
  ) {
    for (const row of seed) this.rows.set(row.id, { ...row });
  }

  async list(): Promise<ResourceRow[]> {
    return [...this.rows.values()].map((r) => ({ ...r }));
  }

  async getById(id: string): Promise<ResourceRow | null> {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }

  async insert(values: Record<string, unknown>): Promise<ResourceRow> {
    const row: ResourceRow = { id: `${this.spec.path}-${++this.seq}`, ...values };
    this.rows.set(row.id, row);
    return { ...row };
  }

  async update(id: string, values: Record<string, unknown>): Promise<ResourceRow | null> {
    const row = this.rows.get(id);
    if (!row) return null;
    Object.assign(row, values);
    return { ...row };
  }

  async remove(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}
