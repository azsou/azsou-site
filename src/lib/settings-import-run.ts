/** G12：设置导入逐项保存并如实汇报。非原子：失败前已保存的项会保留。 */
export type ImportRun = {
  saved: string[];
  failed: { slug: string; error: unknown } | null;
  skipped: string[];
};

export async function runSettingsImport<T extends { slug: string }>(
  items: readonly T[],
  save: (item: T) => Promise<unknown>,
): Promise<ImportRun> {
  const saved: string[] = [];
  for (let i = 0; i < items.length; i++) {
    try {
      await save(items[i]);
      saved.push(items[i].slug);
    } catch (error) {
      return {
        saved,
        failed: { slug: items[i].slug, error },
        skipped: items.slice(i + 1).map((x) => x.slug),
      };
    }
  }
  return { saved, failed: null, skipped: [] };
}

/** 只要有一项已写库，就必须清设置缓存，否则页面继续显示旧值。 */
export function shouldClearSettingsCache(r: ImportRun): boolean {
  return r.saved.length > 0;
}

export function describeImport(r: ImportRun, label: (slug: string) => string, reason: string): string {
  if (!r.failed) return `已导入 ${r.saved.length} 项设置。`;
  const join = (xs: string[]) => (xs.length ? xs.map(label).join('、') : '无');
  return `导入未完成。已保存：${join(r.saved)}；失败：${label(r.failed.slug)}（${reason}）；未处理：${join(r.skipped)}。已保存的项不会回滚，修正后可重新导入。`;
}
