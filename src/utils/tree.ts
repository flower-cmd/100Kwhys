import type { Note } from '../types/note';

export interface NoteTreeNode {
  note: Note;
  children: NoteTreeNode[];
  depth: number;
  /** True when the note itself matched the active filter/search (false if included only as ancestor context). */
  matchedDirectly: boolean;
  /** Total number of visible descendants underneath this node. */
  descendantCount: number;
}

export interface ParentOption {
  id: string;
  title: string;
  category: string;
  depth: number;
  label: string;
}

/**
 * Returns the ancestor chain from root -> ... -> immediate parent (excluding noteId itself).
 * Cycle-safe via visited set.
 */
export function getAncestorChain(allNotes: Note[], noteId: string): Note[] {
  const byId = new Map<string, Note>();
  for (const n of allNotes) byId.set(n.id, n);

  const chain: Note[] = [];
  const visited = new Set<string>([noteId]);
  let current = byId.get(noteId);

  while (current?.parentId) {
    if (visited.has(current.parentId)) break;
    const parent = byId.get(current.parentId);
    if (!parent) break;
    visited.add(parent.id);
    chain.unshift(parent);
    current = parent;
  }

  return chain;
}

/**
 * Returns all descendant IDs under `noteId` (excluding `noteId` itself).
 * Used to prevent circular parent selection in the Editor.
 */
export function getDescendantIds(allNotes: Note[], noteId: string): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const n of allNotes) {
    if (n.parentId) {
      const list = childrenMap.get(n.parentId) || [];
      list.push(n.id);
      childrenMap.set(n.parentId, list);
    }
  }

  const descendants = new Set<string>();
  const stack = [...(childrenMap.get(noteId) || [])];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === noteId || descendants.has(id)) continue;
    descendants.add(id);
    const kids = childrenMap.get(id);
    if (kids) {
      for (const k of kids) stack.push(k);
    }
  }
  return descendants;
}

/**
 * Returns direct child notes of `parentId`, sorted oldest-first (reading progression order)
 * or by a custom comparator.
 */
export function getDirectChildren(allNotes: Note[], parentId: string): Note[] {
  return allNotes
    .filter((n) => n.parentId === parentId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Builds a VS Code-style collapsible tree from `visibleNotes` (already sorted and filtered),
 * automatically pulling in ancestor context nodes when a nested sub-topic matches a search/filter
 * so sub-topics are always discoverable in hierarchy context.
 */
export function buildNoteTree(
  allNotes: Note[],
  visibleNotes: Note[],
  includeAncestorContext: boolean
): NoteTreeNode[] {
  const allById = new Map<string, Note>();
  for (const n of allNotes) allById.set(n.id, n);

  const visibleOrder = new Map<string, number>();
  visibleNotes.forEach((n, idx) => visibleOrder.set(n.id, idx));

  const includedMap = new Map<string, Note>();
  for (const n of visibleNotes) {
    includedMap.set(n.id, n);
  }

  if (includeAncestorContext) {
    for (const n of visibleNotes) {
      const ancestors = getAncestorChain(allNotes, n.id);
      for (const anc of ancestors) {
        if (!includedMap.has(anc.id)) {
          includedMap.set(anc.id, anc);
        }
      }
    }
  }

  const childrenByParent = new Map<string, Note[]>();
  const roots: Note[] = [];

  for (const note of includedMap.values()) {
    // Only attach under parent if parent is also in the included set (and not self)
    if (note.parentId && note.parentId !== note.id && includedMap.has(note.parentId)) {
      const list = childrenByParent.get(note.parentId) || [];
      list.push(note);
      childrenByParent.set(note.parentId, list);
    } else {
      roots.push(note);
    }
  }

  const sortByVisibleOrder = (a: Note, b: Note) => {
    const idxA = visibleOrder.get(a.id);
    const idxB = visibleOrder.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return b.updatedAt - a.updatedAt;
  };

  roots.sort(sortByVisibleOrder);

  const visited = new Set<string>();

  const buildNode = (note: Note, depth: number): NoteTreeNode => {
    visited.add(note.id);
    const rawKids = (childrenByParent.get(note.id) || []).filter(
      (k) => !visited.has(k.id)
    );
    // Keep child sub-topics in chronological order (follow-up progression) unless searching
    rawKids.sort((a, b) => {
      if (includeAncestorContext && visibleOrder.size < allNotes.length) {
        return sortByVisibleOrder(a, b);
      }
      return a.createdAt - b.createdAt;
    });

    const childNodes = rawKids.map((kid) => buildNode(kid, depth + 1));
    const descendantCount = childNodes.reduce(
      (sum, child) => sum + 1 + child.descendantCount,
      0
    );

    return {
      note,
      children: childNodes,
      depth,
      matchedDirectly: visibleOrder.has(note.id),
      descendantCount,
    };
  };

  const treeRoots = roots.map((r) => buildNode(r, 0));

  // Safeguard: if any cyclic nodes weren't visited, attach them as roots so nothing is ever lost
  for (const note of includedMap.values()) {
    if (!visited.has(note.id)) {
      treeRoots.push(buildNode(note, 0));
    }
  }

  return treeRoots;
}

/**
 * Builds a flat indented list of selectable parent topics for the Editor dropdown,
 * excluding `excludeNoteId` and all of its descendants (preventing cycles).
 */
export function getParentSelectOptions(
  allNotes: Note[],
  excludeNoteId?: string
): ParentOption[] {
  const excluded = new Set<string>();
  if (excludeNoteId) {
    excluded.add(excludeNoteId);
    for (const d of getDescendantIds(allNotes, excludeNoteId)) {
      excluded.add(d);
    }
  }

  const eligible = allNotes.filter((n) => !excluded.has(n.id));
  const tree = buildNoteTree(eligible, eligible, false);
  const options: ParentOption[] = [];

  const walk = (nodes: NoteTreeNode[]) => {
    for (const node of nodes) {
      const prefix = node.depth > 0 ? `${'　'.repeat(node.depth)}└ ` : '';
      options.push({
        id: node.note.id,
        title: node.note.title,
        category: node.note.category,
        depth: node.depth,
        label: `${prefix}${node.note.title}`,
      });
      walk(node.children);
    }
  };

  walk(tree);
  return options;
}

/**
 * Builds a nested subtree rooted at `rootNoteId` (returning its direct child NoteTreeNodes).
 */
export function buildSubtree(allNotes: Note[], rootNoteId: string): NoteTreeNode[] {
  const childrenByParent = new Map<string, Note[]>();
  for (const n of allNotes) {
    if (!n.parentId || n.parentId === n.id) continue;
    const list = childrenByParent.get(n.parentId) || [];
    list.push(n);
    childrenByParent.set(n.parentId, list);
  }

  const visited = new Set<string>([rootNoteId]);

  const walk = (parentId: string, depth: number): NoteTreeNode[] => {
    const kids = (childrenByParent.get(parentId) || [])
      .filter((k) => !visited.has(k.id))
      .sort((a, b) => a.createdAt - b.createdAt);

    return kids.map((kid) => {
      visited.add(kid.id);
      const childNodes = walk(kid.id, depth + 1);
      const descendantCount = childNodes.reduce(
        (sum, c) => sum + 1 + c.descendantCount,
        0
      );
      return {
        note: kid,
        children: childNodes,
        depth,
        matchedDirectly: true,
        descendantCount,
      };
    });
  };

  return walk(rootNoteId, 0);
}
