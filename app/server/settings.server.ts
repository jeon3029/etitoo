import { eq } from "drizzle-orm";
import type { Db } from "./db.server";
import { appSettings } from "./schema";

export const DEFAULT_TEMPLATE_KEY = "default_template";

export async function getSetting(db: Db, key: string): Promise<string> {
  const row = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .get();
  return row?.value ?? "";
}

export async function setSetting(db: Db, key: string, value: string, now: Date) {
  const updatedAt = now.toISOString();
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt } });
}
