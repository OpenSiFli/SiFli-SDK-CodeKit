import type { KconfigNode } from '../types';

export interface ContentRow {
  key: string;
  kind: 'node' | 'choice';
  prompt: string;
  symbol: string;
  dependsOn?: string;
  visible: boolean;
  editable: boolean;
  detailId: string;
  node?: KconfigNode;
  options: KconfigNode[];
}

export type NodeValueResolver = (node: KconfigNode) => string;

/**
 * Kconfig choice symbols carry the owning `choiceId`, the `choice` node itself does not.
 * Build the reverse lookup so a group of choice items can still show the choice prompt
 * and the full option list.
 */
export function buildChoiceParentMap(nodes: KconfigNode[]): Map<string, KconfigNode> {
  const parents = new Map<string, KconfigNode>();
  const visit = (current: KconfigNode[]) => {
    for (const node of current) {
      if (node.kind === 'choice') {
        for (const child of node.children) {
          if (child.choiceId && !parents.has(child.choiceId)) {
            parents.set(child.choiceId, node);
          }
        }
      }
      visit(node.children);
    }
  };
  visit(nodes);
  return parents;
}

export function buildChoiceOptions(node: KconfigNode, resolveValue: NodeValueResolver): KconfigNode[] {
  const selection = resolveValue(node);
  return node.children.filter(child => !!child.symbol && (child.visible || child.symbol === selection));
}

/**
 * The single selected option of a choice group. A pending edit wins over the snapshot,
 * otherwise the group would keep rendering the old selection until the preview returns
 * and clicking the old option would be swallowed as "already selected".
 */
export function resolveChoiceSelection(
  options: KconfigNode[],
  changes: Record<string, string>
): string {
  const pendingSelected = options.find(option => changes[option.symbol] === 'y');
  if (pendingSelected) {
    return pendingSelected.symbol;
  }
  const pendingTristate = options.find(option => {
    const change = changes[option.symbol];
    return !!change && change !== 'n';
  });
  if (pendingTristate) {
    return pendingTristate.symbol;
  }
  const snapshotSelected = options.find(option => option.value === 'y');
  if (snapshotSelected) {
    return snapshotSelected.symbol;
  }
  const snapshotTristate = options.find(option => !!option.value && option.value !== 'n');
  return snapshotTristate?.symbol ?? '';
}

/**
 * Radio buttons submit `y`. A tristate choice in `m` mode only offers `['n', 'm']`,
 * so such a group must keep per-symbol controls instead.
 */
export function canUseRadioChoice(options: KconfigNode[], resolveValue: NodeValueResolver): boolean {
  const changeable = options.filter(option => !!option.symbol && resolveValue(option) !== 'y');
  return changeable.every(option => option.assignable.includes('y'));
}

/**
 * A Kconfig choice holds exactly one selection, so picking one option must drop any
 * pending edit of its siblings. Assigning `n` to the siblings is not safe here: a
 * mandatory choice does not list `n` as assignable once another option is selected.
 */
export function applyChoiceSelection(
  changes: Record<string, string>,
  nodes: KconfigNode[],
  symbol: string,
  value: string,
  baseline: Record<string, string> = {}
): Record<string, string> {
  const target = nodes.find(node => node.symbol === symbol);
  const next = { ...changes };

  // Only `y` is exclusive. A tristate choice in `m` mode legitimately keeps several
  // options at `m`, so those edits must not clear each other.
  const exclusiveSelection = !!target?.choiceId && value === 'y';
  if (exclusiveSelection) {
    for (const sibling of nodes) {
      if (sibling.choiceId === target.choiceId && sibling.symbol !== symbol) {
        delete next[sibling.symbol];
      }
    }
  }

  const original = symbol in baseline ? baseline[symbol] : target?.value;
  // Other pending edits can change the group's default, even when the chosen symbol
  // had this value on disk. Keep the explicit selection in that case.
  const keepSelection = exclusiveSelection && Object.keys(next).some(key => key !== symbol);
  if (original === value && !keepSelection) {
    delete next[symbol];
  } else {
    next[symbol] = value;
  }
  return next;
}

function choiceGroupOf(
  node: KconfigNode,
  parents: Map<string, KconfigNode>
): { parent: KconfigNode | null; options: KconfigNode[] } {
  if (node.kind === 'choice') {
    return { parent: node, options: node.children };
  }
  const parent = node.choiceId ? parents.get(node.choiceId) ?? null : null;
  return { parent, options: parent ? parent.children : [node] };
}

/**
 * Collapse choice items into a single row: a Kconfig choice only ever accepts one
 * selection, so rendering its symbols as independent rows is wrong. Options come from
 * the parent choice node, not from the passed-in list, so selecting a single item in
 * the tree still shows every sibling the user can switch to.
 */
export function buildContentRows(
  nodes: KconfigNode[],
  parents: Map<string, KconfigNode>,
  resolveValue: NodeValueResolver
): ContentRow[] {
  const rows: ContentRow[] = [];
  const renderedChoiceIds = new Set<string>();

  for (const node of nodes) {
    if (node.kind === 'choice' || (node.kind === 'choice-item' && node.choiceId)) {
      const { parent } = choiceGroupOf(node, parents);
      const groupKey = parent?.id ?? node.choiceId ?? node.id;
      if (renderedChoiceIds.has(groupKey)) {
        continue;
      }
      renderedChoiceIds.add(groupKey);

      const options = parent ? buildChoiceOptions(parent, resolveValue) : [node];
      for (const option of options) {
        if (option.choiceId) {
          renderedChoiceIds.add(option.choiceId);
        }
      }

      if (canUseRadioChoice(options, resolveValue)) {
        rows.push({
          key: groupKey,
          kind: 'choice',
          prompt: parent?.prompt ?? node.prompt,
          symbol: '',
          dependsOn: parent?.dependsOn,
          visible: parent?.visible ?? node.visible,
          editable: parent?.editable ?? node.editable,
          detailId: parent?.id ?? node.id,
          options,
        });
        continue;
      }

      for (const option of options) {
        rows.push({
          key: option.id,
          kind: 'node',
          prompt: option.prompt,
          symbol: option.symbol,
          dependsOn: option.dependsOn,
          visible: option.visible,
          editable: option.editable,
          detailId: option.id,
          node: option,
          options: [],
        });
      }
      continue;
    }

    rows.push({
      key: node.id,
      kind: 'node',
      prompt: node.prompt,
      symbol: node.symbol,
      dependsOn: node.dependsOn,
      visible: node.visible,
      editable: node.editable,
      detailId: node.id,
      node,
      options: [],
    });
  }

  return rows;
}
