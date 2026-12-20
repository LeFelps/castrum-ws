export interface MigrationResult {
  outDir: string;
  count: number;
  trackIds: string[];
}

export function migrateCatapimbasSoundtrack(
  sourceTsPath: string,
  targetDir: string,
  options?: { force?: boolean }
): Promise<MigrationResult>;
