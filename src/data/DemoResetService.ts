import { ALL_DEMO_STORES, type DemoDatabase } from "./DemoDatabase";
import { DemoSeedService } from "./DemoSeedService";
import type { DemoSeedMeta } from "./demoTypes";

export interface DemoResetReport {
  userModifiedRecordsRemoved: number;
  seedRecordsRestoredAt: string;
  meta: DemoSeedMeta;
}

export class DemoResetService {
  private readonly seeder: DemoSeedService;

  constructor(private readonly db: DemoDatabase) {
    this.seeder = new DemoSeedService(db);
  }

  async countUserMutatedRecords(): Promise<number> {
    let count = 0;
    for (const store of ALL_DEMO_STORES) {
      if (store === "meta") continue;
      const rows = await this.db.getAll<{ origin?: string }>(store);
      count += rows.filter((row) => row.origin === "user").length;
    }
    return count;
  }

  async resetAllDemoData(): Promise<DemoResetReport> {
    const userModifiedRecordsRemoved = await this.countUserMutatedRecords();
    await this.db.clearAll();
    const meta = await this.seeder.seedAll();
    return {
      userModifiedRecordsRemoved,
      seedRecordsRestoredAt: meta.seededAt,
      meta,
    };
  }
}
