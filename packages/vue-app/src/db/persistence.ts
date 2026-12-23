import { addRxPlugin, createRxDatabase } from 'rxdb/plugins/core';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { wrappedValidateAjvStorage } from 'rxdb/plugins/validate-ajv';
import type { RxCollection, RxDatabase, RxJsonSchema } from 'rxdb';
import type { CheckersUserSettings, GameState } from '@checkers/core';

const DB_NAME = 'checkers3d_vue';
const DOC_ID = 'current';

interface GameRecord {
  id: string;
  stateJson: string;
  updatedAt: number;
}

interface SettingsRecord {
  id: string;
  settingsJson: string;
  updatedAt: number;
}

type CheckersCollections = {
  game: RxCollection<GameRecord>;
  settings: RxCollection<SettingsRecord>;
};

type CheckersDatabase = RxDatabase<CheckersCollections>;

const gameSchema: RxJsonSchema<GameRecord> = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 20 },
    stateJson: { type: 'string' },
    updatedAt: { type: 'number' },
  },
  required: ['id', 'stateJson', 'updatedAt'],
};

const settingsSchema: RxJsonSchema<SettingsRecord> = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 20 },
    settingsJson: { type: 'string' },
    updatedAt: { type: 'number' },
  },
  required: ['id', 'settingsJson', 'updatedAt'],
};

let dbPromise: Promise<CheckersDatabase> | null = null;

function getDb(): Promise<CheckersDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      if (import.meta.env.DEV) {
        const { RxDBDevModePlugin } = await import('rxdb/plugins/dev-mode');
        addRxPlugin(RxDBDevModePlugin);
      }
      const storage = wrappedValidateAjvStorage({ storage: getRxStorageDexie() });
      const db = await createRxDatabase<CheckersCollections>({
        name: DB_NAME,
        storage,
        closeDuplicates: true,
      });
      await db.addCollections({
        game: { schema: gameSchema },
        settings: { schema: settingsSchema },
      });
      return db;
    })();
  }
  return dbPromise;
}

export async function loadSavedGame(): Promise<GameState | null> {
  try {
    const db = await getDb();
    const doc = await db.game.findOne(DOC_ID).exec();
    return doc ? (JSON.parse(doc.stateJson) as GameState) : null;
  } catch {
    return null;
  }
}

export async function saveGameState(state: GameState): Promise<void> {
  try {
    const db = await getDb();
    const stateJson = JSON.stringify(state);
    const updatedAt = Date.now();
    const doc = await db.game.findOne(DOC_ID).exec();
    if (doc) await doc.patch({ stateJson, updatedAt });
    else await db.game.insert({ id: DOC_ID, stateJson, updatedAt });
  } catch {
    return;
  }
}

export async function clearSavedGame(): Promise<void> {
  try {
    const db = await getDb();
    const doc = await db.game.findOne(DOC_ID).exec();
    await doc?.remove();
  } catch {
    return;
  }
}

export async function loadSavedSettings(): Promise<CheckersUserSettings | null> {
  try {
    const db = await getDb();
    const doc = await db.settings.findOne(DOC_ID).exec();
    return doc ? (JSON.parse(doc.settingsJson) as CheckersUserSettings) : null;
  } catch {
    return null;
  }
}

export async function saveUserSettings(settings: CheckersUserSettings): Promise<void> {
  try {
    const db = await getDb();
    const settingsJson = JSON.stringify(settings);
    const updatedAt = Date.now();
    const doc = await db.settings.findOne(DOC_ID).exec();
    if (doc) await doc.patch({ settingsJson, updatedAt });
    else await db.settings.insert({ id: DOC_ID, settingsJson, updatedAt });
  } catch {
    return;
  }
}

export async function clearSavedSettings(): Promise<void> {
  try {
    const db = await getDb();
    const doc = await db.settings.findOne(DOC_ID).exec();
    await doc?.remove();
  } catch {
    return;
  }
}
