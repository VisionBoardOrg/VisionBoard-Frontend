import { create } from "zustand";
import { useEffect, useMemo, useRef } from "react";
import type { BoardItemFull, TaskSimple } from "@/types/board";

interface BoardState {
  workspaceId: string | null;
  itemsById: Record<string, BoardItemFull>;
  itemOrder: string[];
  milestoneIdToItemId: Record<string, string>;
  setItems: (items: BoardItemFull[]) => void;
  moveItem: (id: string, x: number, y: number) => void;
  addItem: (item: BoardItemFull) => void;
  removeItem: (id: string) => void;
  replaceItemId: (tempId: string, realItem: BoardItemFull) => void;
  updateBoardItem: (id: string, updates: Partial<BoardItemFull>) => void;
  updateTaskInMilestone: (milestoneId: string, taskId: string, updates: Partial<TaskSimple>) => void;
  removeTaskFromMilestone: (milestoneId: string, taskId: string) => void;
  addTaskToMilestone: (milestoneId: string, task: TaskSimple) => void;
  getAllItems: () => BoardItemFull[];
  getItem: (id: string) => BoardItemFull | undefined;
}

function getMilestoneId(item: BoardItemFull | undefined): string | null {
  if (!item) return null;
  return item.linkedMilestoneId ?? item.linkedMilestone?.id ?? null;
}

function itemsToRecord(items: BoardItemFull[]): {
  itemsById: Record<string, BoardItemFull>;
  itemOrder: string[];
  milestoneIdToItemId: Record<string, string>;
} {
  const itemsById: Record<string, BoardItemFull> = {};
  const itemOrder: string[] = new Array(items.length);
  const milestoneIdToItemId: Record<string, string> = {};
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    itemsById[item.id] = item;
    itemOrder[i] = item.id;
    const msId = getMilestoneId(item);
    if (msId) milestoneIdToItemId[msId] = item.id;
  }
  return { itemsById, itemOrder, milestoneIdToItemId };
}

export const useBoardStore = create<BoardState>((set, get) => ({
  workspaceId: null,
  itemsById: {},
  itemOrder: [],
  milestoneIdToItemId: {},

  setItems: (items) => {
    const { itemsById, itemOrder, milestoneIdToItemId } = itemsToRecord(items);
    set({ itemsById, itemOrder, milestoneIdToItemId });
  },

  getAllItems: () => {
    const { itemsById, itemOrder } = get();
    const out: BoardItemFull[] = new Array(itemOrder.length);
    for (let i = 0; i < itemOrder.length; i++) {
      out[i] = itemsById[itemOrder[i]];
    }
    return out;
  },

  getItem: (id) => {
    return get().itemsById[id];
  },

  moveItem: (id, x, y) =>
    set((state) => {
      const existing = state.itemsById[id];
      if (!existing) return {};
      if (existing.x === x && existing.y === y) return {};
      return {
        itemsById: {
          ...state.itemsById,
          [id]: { ...existing, x, y },
        },
      };
    }),

  addItem: (item) =>
    set((state) => {
      const prevMsId = getMilestoneId(state.itemsById[item.id]);
      const nextMsId = getMilestoneId(item);
      let nextMilestoneIndex = state.milestoneIdToItemId;
      if (prevMsId !== nextMsId || (nextMsId && state.milestoneIdToItemId[nextMsId] !== item.id)) {
        nextMilestoneIndex = { ...state.milestoneIdToItemId };
        if (prevMsId && nextMilestoneIndex[prevMsId] === item.id) {
          delete nextMilestoneIndex[prevMsId];
        }
        if (nextMsId) {
          nextMilestoneIndex[nextMsId] = item.id;
        }
      }
      if (state.itemsById[item.id]) {
        return {
          itemsById: { ...state.itemsById, [item.id]: item },
          milestoneIdToItemId: nextMilestoneIndex,
        };
      }
      return {
        itemsById: { ...state.itemsById, [item.id]: item },
        itemOrder: [...state.itemOrder, item.id],
        milestoneIdToItemId: nextMilestoneIndex,
      };
    }),

  removeItem: (id) =>
    set((state) => {
      const removed = state.itemsById[id];
      const nextItemsById = { ...state.itemsById };
      delete nextItemsById[id];
      const msId = getMilestoneId(removed);
      let nextMilestoneIndex = state.milestoneIdToItemId;
      if (msId && state.milestoneIdToItemId[msId] === id) {
        nextMilestoneIndex = { ...state.milestoneIdToItemId };
        delete nextMilestoneIndex[msId];
      }
      return {
        itemsById: nextItemsById,
        itemOrder: state.itemOrder.filter((i) => i !== id),
        milestoneIdToItemId: nextMilestoneIndex,
      };
    }),

  replaceItemId: (tempId, realItem) =>
    set((state) => {
      const oldTempItem = state.itemsById[tempId];
      const nextItemsById = { ...state.itemsById };
      delete nextItemsById[tempId];
      nextItemsById[realItem.id] = realItem;
      const nextItemOrder = state.itemOrder.map((id) => (id === tempId ? realItem.id : id));
      if (!oldTempItem) {
        // In case tempId wasn't in order, ensure realItem.id is appended
        if (!nextItemOrder.includes(realItem.id)) {
          nextItemOrder.push(realItem.id);
        }
      }
      const oldMsId = getMilestoneId(oldTempItem);
      const newMsId = getMilestoneId(realItem);
      let nextMilestoneIndex = state.milestoneIdToItemId;
      if (oldMsId || newMsId) {
        nextMilestoneIndex = { ...state.milestoneIdToItemId };
        if (oldMsId && nextMilestoneIndex[oldMsId] === tempId) {
          delete nextMilestoneIndex[oldMsId];
        }
        if (newMsId) {
          nextMilestoneIndex[newMsId] = realItem.id;
        }
      }
      return {
        itemsById: nextItemsById,
        itemOrder: nextItemOrder,
        milestoneIdToItemId: nextMilestoneIndex,
      };
    }),

  updateBoardItem: (id, updates) =>
    set((state) => {
      const existing = state.itemsById[id];
      if (!existing) return {};
      const updated = { ...existing, ...updates };
      let nextMilestoneIndex = state.milestoneIdToItemId;
      if ("linkedMilestoneId" in updates || "linkedMilestone" in updates) {
        const prevMsId = getMilestoneId(existing);
        const nextMsId = getMilestoneId(updated);
        if (prevMsId !== nextMsId) {
          nextMilestoneIndex = { ...state.milestoneIdToItemId };
          if (prevMsId && nextMilestoneIndex[prevMsId] === id) {
            delete nextMilestoneIndex[prevMsId];
          }
          if (nextMsId) {
            nextMilestoneIndex[nextMsId] = id;
          }
        }
      }
      return {
        itemsById: {
          ...state.itemsById,
          [id]: updated,
        },
        milestoneIdToItemId: nextMilestoneIndex,
      };
    }),

  updateTaskInMilestone: (milestoneId, taskId, updates) =>
    set((state) => {
      const boardItemId = state.milestoneIdToItemId[milestoneId];
      if (!boardItemId) return {};
      const item = state.itemsById[boardItemId];
      if (!item?.linkedMilestone) return {};
      const tasks = item.linkedMilestone.tasks ?? [];
      let changed = false;
      const updatedTasks = tasks.map((task) => {
        if (task.id === taskId) {
          changed = true;
          return { ...task, ...updates };
        }
        return task;
      });
      if (!changed) return {};
      return {
        itemsById: {
          ...state.itemsById,
          [boardItemId]: {
            ...item,
            linkedMilestone: { ...item.linkedMilestone, tasks: updatedTasks },
          },
        },
      };
    }),

  removeTaskFromMilestone: (milestoneId, taskId) =>
    set((state) => {
      const boardItemId = state.milestoneIdToItemId[milestoneId];
      if (!boardItemId) return {};
      const item = state.itemsById[boardItemId];
      if (!item?.linkedMilestone) return {};
      const tasks = item.linkedMilestone.tasks ?? [];
      const updatedTasks = tasks.filter((task) => task.id !== taskId);
      if (updatedTasks.length === tasks.length) return {};
      return {
        itemsById: {
          ...state.itemsById,
          [boardItemId]: {
            ...item,
            linkedMilestone: { ...item.linkedMilestone, tasks: updatedTasks },
          },
        },
      };
    }),

  addTaskToMilestone: (milestoneId, task) =>
    set((state) => {
      const boardItemId = state.milestoneIdToItemId[milestoneId];
      if (!boardItemId) return {};
      const item = state.itemsById[boardItemId];
      if (!item?.linkedMilestone) return {};
      const tasks = item.linkedMilestone.tasks ?? [];
      if (tasks.some((t) => t.id === task.id)) return {};
      return {
        itemsById: {
          ...state.itemsById,
          [boardItemId]: {
            ...item,
            linkedMilestone: { ...item.linkedMilestone, tasks: [...tasks, task] },
          },
        },
      };
    }),
}));

export function useBoardItems(): BoardItemFull[] {
  const itemsById = useBoardStore((s) => s.itemsById);
  const itemOrder = useBoardStore((s) => s.itemOrder);
  return useMemo(() => {
    const items: BoardItemFull[] = new Array(itemOrder.length);
    for (let i = 0; i < itemOrder.length; i++) {
      items[i] = itemsById[itemOrder[i]];
    }
    return items;
  }, [itemsById, itemOrder]);
}

export function useBoardItem(id: string | null): BoardItemFull | undefined {
  return useBoardStore((s) => (id ? s.itemsById[id] : undefined));
}

/**
 * Hook that initialises the store with server-side data on first mount or when
 * the workspace changes.
 *
 * F-22: initialItems is seeded into the store on first mount via a ref so
 * subsequent re-renders of the parent server component (which produce a new
 * array reference) do not reset the store and discard optimistic drag updates.
 * After mount, all state is owned by the Zustand store and updated only via
 * addItem / removeItem / updateBoardItem.
 */
export function useBoard(workspaceId: string, initialItems: BoardItemFull[]) {
  // Seed ref — kept fresh via effect, used to hydrate the store when workspaceId changes
  const seedRef = useRef<BoardItemFull[]>(initialItems);
  useEffect(() => {
    seedRef.current = initialItems;
  }, [initialItems]);

  const storeWorkspaceId = useBoardStore((s) => s.workspaceId);
  const itemsById        = useBoardStore((s) => s.itemsById);
  const itemOrder        = useBoardStore((s) => s.itemOrder);

  useEffect(() => {
    // Only (re-)hydrate when the workspace actually changes — never on
    // parent re-renders that produce a new initialItems array reference.
    if (useBoardStore.getState().workspaceId !== workspaceId) {
      const { itemsById: ibi, itemOrder: io, milestoneIdToItemId: msIdx } = itemsToRecord(seedRef.current);
      useBoardStore.setState({ workspaceId, itemsById: ibi, itemOrder: io, milestoneIdToItemId: msIdx });
    }
  }, [workspaceId]);

  const items = useMemo(() => {
    const out: BoardItemFull[] = new Array(itemOrder.length);
    for (let i = 0; i < itemOrder.length; i++) {
      out[i] = itemsById[itemOrder[i]];
    }
    return out;
  }, [itemsById, itemOrder]);

  // Stable action references — never reassigned after store creation.
  const {
    setItems,
    moveItem,
    addItem,
    removeItem,
    replaceItemId,
    updateBoardItem,
    updateTaskInMilestone,
    removeTaskFromMilestone,
    addTaskToMilestone,
    getAllItems,
    getItem,
  } = useBoardStore.getState();

  // Public API is unchanged: same fields as the previous `...store` spread.
  return {
    setItems,
    moveItem,
    addItem,
    removeItem,
    replaceItemId,
    updateBoardItem,
    updateTaskInMilestone,
    removeTaskFromMilestone,
    addTaskToMilestone,
    getAllItems,
    getItem,
    workspaceId: storeWorkspaceId,
    itemsById,
    itemOrder,
    items: storeWorkspaceId === workspaceId ? items : initialItems,
  };
}
