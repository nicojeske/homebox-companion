// PROTOTYPE: one icon per problem kind.
import { Tag, ImageOff, Inbox, Type, Copy, Hash, Tags, FolderTree } from 'lucide-svelte';
import type { Kind } from './state.svelte';
export const KIND_ICON: Record<Kind, typeof Tag> = { notTagged: Tag, noPhoto: ImageOff, catchAll: Inbox, vague: Type, duplicate: Copy, sharedId: Hash, tags: Tags, locations: FolderTree };
