import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  createDefaultTitleFromFilename,
  listPictureFiles,
  picturesDirectory,
  sanitizeFilename,
} from "@/lib/pictures";
import type {
  BoardGame,
  BoardSnapshot,
  ExportGame,
  ExportTier,
  ExportTierItem,
  TierListExport,
} from "@/lib/types";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

type ImportPayload = Partial<TierListExport>;

function buildTierItemWhere(tierId: string | null): Prisma.TierItemWhereInput {
  return tierId === null ? { tierId: null } : { tierId };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function toBoardGame(game: {
  id: string;
  title: string | null;
  filename: string;
}): BoardGame {
  return {
    id: game.id,
    title: game.title,
    filename: game.filename,
  };
}

async function getNextTierPosition(database: DatabaseClient) {
  const aggregate = await database.tier.aggregate({
    _max: {
      position: true,
    },
  });

  return (aggregate._max.position ?? -1) + 1;
}

async function getNextItemPosition(database: DatabaseClient, tierId: string | null) {
  const aggregate = await database.tierItem.aggregate({
    _max: {
      position: true,
    },
    where: buildTierItemWhere(tierId),
  });

  return (aggregate._max.position ?? -1) + 1;
}

async function ensureBootstrapped() {
  const gamesCount = await prisma.game.count();

  if (gamesCount === 0) {
    await syncPicturesFromFilesystem();
  }
}

async function readBoardSnapshot(): Promise<BoardSnapshot> {
  const [tiers, unranked, filesystemCount, databaseCount] = await Promise.all([
    prisma.tier.findMany({
      orderBy: {
        position: "asc",
      },
      include: {
        items: {
          orderBy: {
            position: "asc",
          },
          include: {
            game: true,
          },
        },
      },
    }),
    prisma.tierItem.findMany({
      where: {
        tierId: null,
      },
      orderBy: {
        position: "asc",
      },
      include: {
        game: true,
      },
    }),
    listPictureFiles().then((files) => files.length),
    prisma.game.count(),
  ]);

  return {
    tiers: tiers.map((tier) => ({
      id: tier.id,
      name: tier.name,
      position: tier.position,
      items: tier.items.map((item) => toBoardGame(item.game)),
    })),
    unranked: unranked.map((item) => toBoardGame(item.game)),
    pictureStats: {
      databaseCount,
      filesystemCount,
    },
  };
}

export async function getBoardSnapshot(): Promise<BoardSnapshot> {
  await ensureBootstrapped();
  return readBoardSnapshot();
}

export async function syncPicturesFromFilesystem() {
  const files = await listPictureFiles();

  if (files.length === 0) {
    return readBoardSnapshot();
  }

  const existingGames = await prisma.game.findMany({
    select: {
      filename: true,
    },
  });

  const existingFilenames = new Set(existingGames.map((game) => game.filename));
  const missingFiles = files.filter((filename) => !existingFilenames.has(filename));

  if (missingFiles.length === 0) {
    return readBoardSnapshot();
  }

  await prisma.$transaction(async (transaction) => {
    const startPosition = await getNextItemPosition(transaction, null);
    const newGames = missingFiles.map((filename, index) => {
      const id = randomUUID();

      return {
        id,
        title: createDefaultTitleFromFilename(filename),
        filename,
        itemId: randomUUID(),
        position: startPosition + index,
      };
    });

    await transaction.game.createMany({
      data: newGames.map(({ id, title, filename }) => ({
        id,
        title,
        filename,
      })),
    });

    await transaction.tierItem.createMany({
      data: newGames.map(({ id, itemId, position }) => ({
        id: itemId,
        gameId: id,
        tierId: null,
        position,
      })),
    });
  });

  return readBoardSnapshot();
}

export async function createTier(name?: string) {
  const trimmedName = name?.trim();
  const position = await getNextTierPosition(prisma);

  return prisma.tier.create({
    data: {
      name: trimmedName || `Рівень ${position + 1}`,
      position,
    },
  });
}

export async function renameTier(tierId: string, name: string) {
  const trimmedName = name.trim();

  if (!trimmedName) {
    throw new Error("Назва рівня не може бути порожньою.");
  }

  return prisma.tier.update({
    where: {
      id: tierId,
    },
    data: {
      name: trimmedName,
    },
  });
}

export async function deleteTier(tierId: string) {
  await prisma.$transaction(async (transaction) => {
    const tier = await transaction.tier.findUnique({
      where: {
        id: tierId,
      },
      select: {
        id: true,
        position: true,
      },
    });

    if (!tier) {
      throw new Error("Рівень не знайдено.");
    }

    const tierItems = await transaction.tierItem.findMany({
      where: {
        tierId,
      },
      orderBy: {
        position: "asc",
      },
      select: {
        id: true,
      },
    });

    const unrankedStart = await getNextItemPosition(transaction, null);

    for (const [index, item] of tierItems.entries()) {
      await transaction.tierItem.update({
        where: {
          id: item.id,
        },
        data: {
          tierId: null,
          position: unrankedStart + index,
        },
      });
    }

    await transaction.tier.delete({
      where: {
        id: tierId,
      },
    });

    await transaction.tier.updateMany({
      where: {
        position: {
          gt: tier.position,
        },
      },
      data: {
        position: {
          decrement: 1,
        },
      },
    });
  });
}

export async function reorderTiers(tierIds: string[]) {
  const tiers = await prisma.tier.findMany({
    select: {
      id: true,
    },
    orderBy: {
      position: "asc",
    },
  });

  if (tiers.length !== tierIds.length) {
    throw new Error("Неможливо змінити порядок рівнів: кількість елементів не збігається.");
  }

  const currentIds = new Set(tiers.map((tier) => tier.id));
  const nextIds = new Set(tierIds);

  if (currentIds.size !== nextIds.size || tierIds.some((id) => !currentIds.has(id))) {
    throw new Error("Неможливо змінити порядок рівнів: знайдено невідомі ідентифікатори.");
  }

  await prisma.$transaction(
    tierIds.map((tierId, index) =>
      prisma.tier.update({
        where: {
          id: tierId,
        },
        data: {
          position: index,
        },
      }),
    ),
  );
}

export async function moveGame(gameId: string, tierId: string | null, position: number) {
  await prisma.$transaction(async (transaction) => {
    const item = await transaction.tierItem.findUnique({
      where: {
        gameId,
      },
      select: {
        id: true,
        gameId: true,
        tierId: true,
        position: true,
      },
    });

    if (!item) {
      throw new Error("Гру не знайдено.");
    }

    const sourceTierId = item.tierId;
    const sourcePosition = item.position;

    if (sourceTierId === tierId) {
      const sourceCount = await transaction.tierItem.count({
        where: buildTierItemWhere(sourceTierId),
      });
      const nextPosition = clamp(position, 0, Math.max(sourceCount - 1, 0));

      if (nextPosition === sourcePosition) {
        return;
      }

      if (nextPosition > sourcePosition) {
        await transaction.tierItem.updateMany({
          where: {
            ...buildTierItemWhere(sourceTierId),
            position: {
              gt: sourcePosition,
              lte: nextPosition,
            },
          },
          data: {
            position: {
              decrement: 1,
            },
          },
        });
      } else {
        await transaction.tierItem.updateMany({
          where: {
            ...buildTierItemWhere(sourceTierId),
            position: {
              gte: nextPosition,
              lt: sourcePosition,
            },
          },
          data: {
            position: {
              increment: 1,
            },
          },
        });
      }

      await transaction.tierItem.update({
        where: {
          id: item.id,
        },
        data: {
          position: nextPosition,
        },
      });

      return;
    }

    const destinationCount = await transaction.tierItem.count({
      where: buildTierItemWhere(tierId),
    });
    const nextPosition = clamp(position, 0, destinationCount);

    await transaction.tierItem.updateMany({
      where: {
        ...buildTierItemWhere(sourceTierId),
        position: {
          gt: sourcePosition,
        },
      },
      data: {
        position: {
          decrement: 1,
        },
      },
    });

    await transaction.tierItem.updateMany({
      where: {
        ...buildTierItemWhere(tierId),
        position: {
          gte: nextPosition,
        },
      },
      data: {
        position: {
          increment: 1,
        },
      },
    });

    await transaction.tierItem.update({
      where: {
        id: item.id,
      },
      data: {
        tierId,
        position: nextPosition,
      },
    });
  });
}

export async function uploadPicture(formData: FormData) {
  const file = formData.get("file");
  const requestedTitle = formData.get("title");

  if (!(file instanceof File)) {
    throw new Error("Файл зображення не завантажено.");
  }

  const sanitizedFilename = sanitizeFilename(file.name);

  if (!sanitizedFilename) {
    throw new Error("Непідтримувана або некоректна назва файлу.");
  }

  const existing = await prisma.game.findUnique({
    where: {
      filename: sanitizedFilename,
    },
    select: {
      id: true,
    },
  });

  if (existing) {
    throw new Error("Зображення з такою назвою файлу вже існує.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.mkdir(picturesDirectory, { recursive: true });
  await fs.writeFile(path.join(picturesDirectory, sanitizedFilename), buffer);

  await prisma.$transaction(async (transaction) => {
    const gameId = randomUUID();
    const position = await getNextItemPosition(transaction, null);

    await transaction.game.create({
      data: {
        id: gameId,
        title:
          typeof requestedTitle === "string" && requestedTitle.trim()
            ? requestedTitle.trim()
            : createDefaultTitleFromFilename(sanitizedFilename),
        filename: sanitizedFilename,
      },
    });

    await transaction.tierItem.create({
      data: {
        id: randomUUID(),
        gameId,
        tierId: null,
        position,
      },
    });
  });

  return readBoardSnapshot();
}

export async function deleteGame(gameId: string) {
  const game = await prisma.game.findUnique({
    where: {
      id: gameId,
    },
    select: {
      id: true,
      filename: true,
    },
  });

  if (!game) {
    throw new Error("Гру не знайдено.");
  }

  await prisma.game.delete({
    where: {
      id: gameId,
    },
  });

  try {
    await fs.unlink(path.join(picturesDirectory, game.filename));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  return readBoardSnapshot();
}

export async function exportTierList(): Promise<TierListExport> {
  const [games, tiers, tierItems] = await Promise.all([
    prisma.game.findMany({
      orderBy: {
        createdAt: "asc",
      },
    }),
    prisma.tier.findMany({
      orderBy: {
        position: "asc",
      },
    }),
    prisma.tierItem.findMany({
      orderBy: [
        {
          tierId: "asc",
        },
        {
          position: "asc",
        },
      ],
    }),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    games: games.map<ExportGame>((game) => ({
      id: game.id,
      title: game.title,
      filename: game.filename,
      createdAt: game.createdAt.toISOString(),
    })),
    tiers: tiers.map<ExportTier>((tier) => ({
      id: tier.id,
      name: tier.name,
      position: tier.position,
    })),
    tierItems: tierItems.map<ExportTierItem>((item) => ({
      id: item.id,
      gameId: item.gameId,
      tierId: item.tierId,
      position: item.position,
    })),
  };
}

function normalizeImportPayload(payload: ImportPayload): TierListExport {
  if (!Array.isArray(payload.games) || !Array.isArray(payload.tiers) || !Array.isArray(payload.tierItems)) {
    throw new Error("У файлі імпорту бракує однієї з обов'язкових колекцій.");
  }

  const games = payload.games.map((game) => {
    if (!game || typeof game.filename !== "string") {
      throw new Error("Файл імпорту містить некоректний запис гри.");
    }

    return {
      id: typeof game.id === "string" && game.id ? game.id : randomUUID(),
      title: typeof game.title === "string" ? game.title : null,
      filename: game.filename,
      createdAt:
        typeof game.createdAt === "string" && !Number.isNaN(Date.parse(game.createdAt))
          ? game.createdAt
          : new Date().toISOString(),
    };
  });

  const tiers = payload.tiers.map((tier, index) => {
    if (!tier || typeof tier.name !== "string") {
      throw new Error("Файл імпорту містить некоректний запис рівня.");
    }

    return {
      id: typeof tier.id === "string" && tier.id ? tier.id : randomUUID(),
      name: tier.name.trim() || `Рівень ${index + 1}`,
      position: typeof tier.position === "number" ? tier.position : index,
    };
  });

  const gameIds = new Set(games.map((game) => game.id));
  const tierIds = new Set(tiers.map((tier) => tier.id));

  const tierItems = payload.tierItems.map((item, index) => {
    if (!item || typeof item.gameId !== "string") {
      throw new Error("Файл імпорту містить некоректний запис елемента рівня.");
    }

    if (!gameIds.has(item.gameId)) {
      throw new Error("Файл імпорту містить елемент рівня з посиланням на невідому гру.");
    }

    if (item.tierId !== null && typeof item.tierId !== "string") {
      throw new Error("Файл імпорту містить некоректне призначення рівня.");
    }

    if (item.tierId && !tierIds.has(item.tierId)) {
      throw new Error("Файл імпорту містить елемент рівня з посиланням на невідомий рівень.");
    }

    return {
      id: typeof item.id === "string" && item.id ? item.id : randomUUID(),
      gameId: item.gameId,
      tierId: item.tierId ?? null,
      position: typeof item.position === "number" ? item.position : index,
    };
  });

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    games,
    tiers,
    tierItems,
  };
}

export async function importTierList(payload: ImportPayload) {
  const normalized = normalizeImportPayload(payload);

  await prisma.$transaction(async (transaction) => {
    await transaction.tierItem.deleteMany();
    await transaction.tier.deleteMany();
    await transaction.game.deleteMany();

    if (normalized.games.length > 0) {
      await transaction.game.createMany({
        data: normalized.games.map((game) => ({
          id: game.id,
          title: game.title,
          filename: game.filename,
          createdAt: new Date(game.createdAt),
        })),
      });
    }

    if (normalized.tiers.length > 0) {
      await transaction.tier.createMany({
        data: normalized.tiers,
      });
    }

    if (normalized.tierItems.length > 0) {
      await transaction.tierItem.createMany({
        data: normalized.tierItems,
      });
    }
  });

  return getBoardSnapshot();
}
