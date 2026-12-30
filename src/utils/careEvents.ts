import { useEffect, useState } from 'react';
import type { InputSubTab, MainTab, Member } from '../types/care';

export const OPEN_PROFILE_EVENT = 'care:open-member-profile';
export const CARE_JUMP_EVENT = 'care:jump-to-tab';
export const HIERARCHY_TAGS_EVENT = 'care:hierarchy-tags-changed';
const HIERARCHY_TAGS_KEY = 'care_show_hierarchy_tags';

export interface CareJumpPayload {
  tab: MainTab;
  inputSubTab?: InputSubTab;
}

export function emitOpenMemberProfile(member: Member): void {
  window.dispatchEvent(new CustomEvent<Member>(OPEN_PROFILE_EVENT, { detail: member }));
}

export function emitCareJump(tab: MainTab, inputSubTab?: InputSubTab): void {
  window.dispatchEvent(
    new CustomEvent<CareJumpPayload>(CARE_JUMP_EVENT, {
      detail: { tab, inputSubTab },
    })
  );
}

export function getHierarchyTagsVisible(): boolean {
  try {
    return localStorage.getItem(HIERARCHY_TAGS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setHierarchyTagsVisible(visible: boolean): void {
  try {
    localStorage.setItem(HIERARCHY_TAGS_KEY, visible ? 'true' : 'false');
  } catch {}
  window.dispatchEvent(new CustomEvent<boolean>(HIERARCHY_TAGS_EVENT, { detail: visible }));
}

export function useHierarchyTagsVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(getHierarchyTagsVisible);
  useEffect(() => {
    const onChange = (e: Event) => {
      setVisible(Boolean((e as CustomEvent<boolean>).detail));
    };
    window.addEventListener(HIERARCHY_TAGS_EVENT, onChange);
    return () => window.removeEventListener(HIERARCHY_TAGS_EVENT, onChange);
  }, []);
  return visible;
}
