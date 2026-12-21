<script lang="ts">
	/**
	 * ApprovalItemPanel - Expandable panel for viewing/editing a pending approval action
	 *
	 * Supports three action types across items, tags, and locations:
	 * - create: Full editable form (items get extended fields, tags/locations get name + description)
	 * - update: Shows only fields being changed (editable)
	 * - delete: Read-only verification view with entity-specific tagging
	 */
	import { slide } from 'svelte/transition';
	import { Trash2, Plus, Pencil, Eye, X, Check } from 'lucide-svelte';
	import type { PendingApproval } from '../api/chat';
	import {
		ItemCoreFields,
		ItemExtendedFields,
		TagSelector,
		LocationSelector,
		UpdateFieldEditor,
	} from './form';
	import { FOCUS_RING } from './partStyles';

	/** The 44px square icon buttons on each row. */
	const ROW_BUTTON = `flex h-touch w-touch shrink-0 items-center justify-center rounded-control border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;

	type ActionType = 'delete' | 'create' | 'update';

	// Fallback action type mapping for backwards compatibility (before backend sends action_type)
	const FALLBACK_ACTION_TYPE_MAP: Record<string, ActionType> = {
		delete_item: 'delete',
		delete_tag: 'delete',
		delete_location: 'delete',
		create_item: 'create',
		create_tag: 'create',
		create_location: 'create',
	};

	/**
	 * Get action type from display_info (preferred) or derive from tool name (fallback).
	 * The backend now provides action_type in display_info, but we keep the fallback
	 * for backwards compatibility with older sessions.
	 */
	function getActionType(toolName: string, displayInfo?: { action_type?: ActionType }): ActionType {
		// Prefer backend-provided action_type
		if (displayInfo?.action_type) {
			return displayInfo.action_type;
		}
		// Fallback to map, then default to 'update'
		return FALLBACK_ACTION_TYPE_MAP[toolName] ?? 'update';
	}

	interface Props {
		approval: PendingApproval;
		isProcessing: boolean;
		onApprove: (approvalId: string, modifiedParams?: Record<string, unknown>) => void;
		onReject: (approvalId: string) => void;
		expanded?: boolean;
		onToggleExpand?: () => void;
		onParamsChange?: (
			approvalId: string,
			modifiedParams: Record<string, unknown> | undefined
		) => void;
	}

	let {
		approval,
		isProcessing,
		onApprove,
		onReject,
		expanded = false,
		onToggleExpand,
		onParamsChange,
	}: Props = $props();

	// UI state
	let showExtendedFields = $state(false);
	let processingAction = $state<'approve' | 'reject' | null>(null);

	// Core fields state
	let editedName = $state('');
	let editedDescription = $state<string | null>('');
	let editedQuantity = $state(1);
	let editedLocationId = $state('');
	let editedTagIds = $state<string[]>([]);
	let editedNotes = $state<string | null>('');

	// Extended fields state
	let editedManufacturer = $state<string | null>(null);
	let editedModelNumber = $state<string | null>(null);
	let editedSerialNumber = $state<string | null>(null);
	let editedPurchasePrice = $state<number | null>(null);
	let editedPurchaseFrom = $state<string | null>(null);

	// Tag fields state (for update_tag)
	let editedColor = $state<string | null>(null);

	// Location fields state (for update_location)
	let editedParentId = $state<string | null>(null);

	// Helper to safely extract original values from approval parameters
	const originalName = $derived((approval.parameters.name as string | undefined) ?? '');
	const originalDescription = $derived(
		(approval.parameters.description as string | undefined) ?? ''
	);
	const originalQuantity = $derived((approval.parameters.quantity as number | undefined) ?? 1);
	const originalNotes = $derived((approval.parameters.notes as string | undefined) ?? '');
	const originalTagIds = $derived((approval.parameters.tag_ids as string[] | undefined) ?? []);
	const originalLocationId = $derived(
		(approval.parameters.location_id as string | undefined) ?? ''
	);
	const originalManufacturer = $derived(
		(approval.parameters.manufacturer as string | undefined) ?? null
	);
	const originalModelNumber = $derived(
		(approval.parameters.model_number as string | undefined) ?? null
	);
	const originalSerialNumber = $derived(
		(approval.parameters.serial_number as string | undefined) ?? null
	);
	const originalPurchasePrice = $derived(
		(approval.parameters.purchase_price as number | undefined) ?? null
	);
	const originalPurchaseFrom = $derived(
		(approval.parameters.purchase_from as string | undefined) ?? null
	);

	// Tag field originals (for update_tag)
	const originalColor = $derived((approval.parameters.color as string | undefined) ?? null);

	// Location field originals (for update_location)
	const originalParentId = $derived((approval.parameters.parent_id as string | undefined) ?? null);

	// Track which approval we've initialized for
	let initializedForApprovalId = $state<string | null>(null);

	// Initialize edited values when expanded, reset when approval changes
	$effect(() => {
		const currentApprovalId = approval.id;

		// Reset if approval changed
		if (initializedForApprovalId !== null && initializedForApprovalId !== currentApprovalId) {
			initializedForApprovalId = null;
			showExtendedFields = false;
		}

		// Initialize when first expanded for this approval
		if (expanded && initializedForApprovalId !== currentApprovalId) {
			// Core fields
			editedName = originalName;
			editedDescription = originalDescription;
			editedQuantity = originalQuantity;
			editedNotes = originalNotes;
			editedTagIds = [...originalTagIds];
			editedLocationId = originalLocationId;
			// Extended fields
			editedManufacturer = originalManufacturer;
			editedModelNumber = originalModelNumber;
			editedSerialNumber = originalSerialNumber;
			editedPurchasePrice = originalPurchasePrice;
			editedPurchaseFrom = originalPurchaseFrom;
			// Tag fields
			editedColor = originalColor;
			// Location fields
			editedParentId = originalParentId;
			// Auto-expand if any extended field has data
			showExtendedFields = hasAnyExtendedData();
			initializedForApprovalId = currentApprovalId;
		}
	});

	// Clear processing action when isProcessing becomes false
	$effect(() => {
		if (!isProcessing) {
			processingAction = null;
		}
	});

	// Get action type for styling and behavior
	// Prefers backend-provided action_type, falls back to tool name derivation
	const actionType = $derived(getActionType(approval.tool_name, approval.display_info));

	// Get human-readable action description
	const actionDescription = $derived.by(() => {
		const toolName = approval.tool_name;
		const info = approval.display_info;
		const params = approval.parameters;

		// Lend / return / gone cards read as one sentence
		if (info?.summary) return info.summary;

		// Use generic target_name if available (unified field from backend)
		if (info?.target_name) return info.target_name;

		// Items - fallback to item_name for backward compatibility
		if (toolName === 'delete_item') return info?.item_name ?? 'Delete item';
		if (toolName === 'update_item') return info?.item_name ?? 'Update item';
		if (toolName === 'create_item') return info?.item_name ?? 'New item';
		// Tags - use params.name as fallback since tags don't have display_info
		if (toolName === 'create_tag') return (params?.name as string) ?? 'New tag';
		if (toolName === 'update_tag') return (params?.name as string) ?? 'Update tag';
		if (toolName === 'delete_tag') return (params?.name as string) ?? 'Delete tag';
		// Locations
		if (toolName === 'create_location') return (params?.name as string) ?? 'New location';
		if (toolName === 'update_location') return (params?.name as string) ?? 'Update location';
		if (toolName === 'delete_location') return (params?.name as string) ?? 'Delete location';

		return toolName.replace(/_/g, ' ');
	});

	// Determine entity type from tool name for proper labeling
	const entityType = $derived.by(() => {
		if (approval.tool_name.endsWith('_item')) return 'item';
		if (approval.tool_name.endsWith('_tag')) return 'tag';
		if (approval.tool_name.endsWith('_location')) return 'location';
		return 'item';
	});

	// Get the correct ID parameter based on entity type
	const entityIdParam = $derived.by(() => {
		if (entityType === 'tag') return (approval.parameters.tag_id as string) ?? 'Unknown';
		if (entityType === 'location') return (approval.parameters.location_id as string) ?? 'Unknown';
		return (approval.parameters.item_id as string) ?? 'Unknown';
	});

	// Check which fields are being changed (for update actions)
	const fieldsBeingChanged = $derived.by(() => {
		if (actionType !== 'update') return [];
		const fields: string[] = [];
		if (approval.parameters.name !== undefined) fields.push('name');
		if (approval.parameters.description !== undefined) fields.push('description');
		if (approval.parameters.quantity !== undefined) fields.push('quantity');
		if (approval.parameters.notes !== undefined) fields.push('notes');
		if (approval.parameters.tag_ids !== undefined) fields.push('tags');
		// Only add 'location' for item tools, not for location tools
		// (update_location uses location_id as the entity identifier, not a field to change)
		// Using endsWith('_location') for defensive future-proofing against new location tools
		if (
			approval.parameters.location_id !== undefined &&
			!approval.tool_name.endsWith('_location')
		) {
			fields.push('location');
		}
		// Extended fields
		if (approval.parameters.manufacturer !== undefined) fields.push('manufacturer');
		if (approval.parameters.model_number !== undefined) fields.push('model_number');
		if (approval.parameters.serial_number !== undefined) fields.push('serial_number');
		if (approval.parameters.purchase_price !== undefined) fields.push('purchase_price');
		if (approval.parameters.purchase_from !== undefined) fields.push('purchase_from');
		// Tag fields (for update_tag)
		if (approval.parameters.color !== undefined) fields.push('color');
		// Location fields (for update_location)
		if (approval.parameters.parent_id !== undefined) fields.push('parent_id');
		return fields;
	});

	// Helper to compare string arrays
	function arraysEqual(a: string[], b: string[]): boolean {
		if (a.length !== b.length) return false;
		const sortedA = [...a].sort();
		const sortedB = [...b].sort();
		return sortedA.every((val, i) => val === sortedB[i]);
	}

	// Check if any extended field has data in original params
	function hasAnyExtendedData(): boolean {
		return !!(
			originalManufacturer ||
			originalModelNumber ||
			originalSerialNumber ||
			originalPurchasePrice ||
			originalPurchaseFrom
		);
	}

	// Shared helper: check if a field can be modified based on action type
	const allowedFields = $derived(new Set(fieldsBeingChanged));
	function canModifyField(field: string): boolean {
		return actionType !== 'update' || allowedFields.has(field);
	}

	// Check if user has modified any editable parameters
	const hasModifications = $derived.by(() => {
		if (actionType === 'delete') return false;

		return (
			(canModifyField('name') && editedName !== originalName) ||
			(canModifyField('description') && editedDescription !== originalDescription) ||
			(canModifyField('quantity') && editedQuantity !== originalQuantity) ||
			(canModifyField('notes') && editedNotes !== originalNotes) ||
			(canModifyField('tags') && !arraysEqual(editedTagIds, originalTagIds)) ||
			(canModifyField('location') && editedLocationId !== originalLocationId) ||
			(canModifyField('manufacturer') && editedManufacturer !== originalManufacturer) ||
			(canModifyField('model_number') && editedModelNumber !== originalModelNumber) ||
			(canModifyField('serial_number') && editedSerialNumber !== originalSerialNumber) ||
			(canModifyField('purchase_price') && editedPurchasePrice !== originalPurchasePrice) ||
			(canModifyField('purchase_from') && editedPurchaseFrom !== originalPurchaseFrom) ||
			(canModifyField('color') && editedColor !== originalColor) ||
			(canModifyField('parent_id') && editedParentId !== originalParentId)
		);
	});

	// Build modified parameters object (only changed fields)
	function getModifiedParams(): Record<string, unknown> | undefined {
		if (!hasModifications) return undefined;

		const mods: Record<string, unknown> = {};

		if (editedName !== originalName && canModifyField('name')) mods.name = editedName;
		if (editedDescription !== originalDescription && canModifyField('description'))
			mods.description = editedDescription;
		if (editedQuantity !== originalQuantity && canModifyField('quantity'))
			mods.quantity = editedQuantity;
		if (editedNotes !== originalNotes && canModifyField('notes')) mods.notes = editedNotes;
		if (!arraysEqual(editedTagIds, originalTagIds) && canModifyField('tags'))
			mods.tag_ids = editedTagIds;
		if (editedLocationId !== originalLocationId && canModifyField('location'))
			mods.location_id = editedLocationId;
		if (editedManufacturer !== originalManufacturer && canModifyField('manufacturer'))
			mods.manufacturer = editedManufacturer;
		if (editedModelNumber !== originalModelNumber && canModifyField('model_number'))
			mods.model_number = editedModelNumber;
		if (editedSerialNumber !== originalSerialNumber && canModifyField('serial_number'))
			mods.serial_number = editedSerialNumber;
		if (editedPurchasePrice !== originalPurchasePrice && canModifyField('purchase_price'))
			mods.purchase_price = editedPurchasePrice;
		if (editedPurchaseFrom !== originalPurchaseFrom && canModifyField('purchase_from'))
			mods.purchase_from = editedPurchaseFrom;
		if (editedColor !== originalColor && canModifyField('color')) mods.color = editedColor;
		if (editedParentId !== originalParentId && canModifyField('parent_id'))
			mods.parent_id = editedParentId;

		return Object.keys(mods).length > 0 ? mods : undefined;
	}

	// Notify parent when modifications change (for Approve All functionality)
	// Only notify after the panel has been initialized to avoid false positives
	$effect(() => {
		if (onParamsChange && initializedForApprovalId === approval.id) {
			const currentMods = getModifiedParams();
			onParamsChange(approval.id, currentMods);
		}
	});

	// Toggle a tag selection
	function toggleTag(tagId: string) {
		if (editedTagIds.includes(tagId)) {
			editedTagIds = editedTagIds.filter((id) => id !== tagId);
		} else {
			editedTagIds = [...editedTagIds, tagId];
		}
	}

	function handleApprove() {
		processingAction = 'approve';
		const modifiedParams = expanded ? getModifiedParams() : undefined;
		onApprove(approval.id, modifiedParams);
	}

	function handleReject() {
		processingAction = 'reject';
		onReject(approval.id);
	}

	function toggleExpanded() {
		if (onToggleExpand) {
			onToggleExpand();
		}
	}

	function toggleExtendedFieldsPanel() {
		showExtendedFields = !showExtendedFields;
	}
</script>

<div class="font-interface {approval.is_expired ? 'opacity-50' : ''}">
	<!-- Collapsed Header Row -->
	<div class="flex items-center gap-md px-lg py-md">
		<!-- Action Icon: delete takes Late Red (its one job); create and update stay in ink -->
		<div
			class="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border {actionType ===
			'delete'
				? 'border-late-red text-late-red'
				: 'border-card-edge bg-oak-raised text-ink-faded'}"
			aria-hidden="true"
		>
			{#if actionType === 'delete'}
				<Trash2 size={18} />
			{:else if actionType === 'create'}
				<Plus size={18} />
			{:else}
				<Pencil size={18} />
			{/if}
		</div>

		<!-- Action Info: the verb in words, the thing as typed -->
		<div class="min-w-0 flex-1">
			<p
				class="text-caption uppercase tracking-wide {actionType === 'delete'
					? 'text-late-red'
					: 'text-ink-faded'}"
			>
				{actionType}
			</p>
			<p class="break-words font-record text-typed-entry text-ink">
				{actionDescription}
			</p>
		</div>

		<!-- Action Buttons -->
		<div class="flex shrink-0 gap-xs">
			<!-- Expand/Edit Button -->
			<button
				type="button"
				class="{ROW_BUTTON} {expanded
					? 'border-brass-ink bg-brass-wash text-ink'
					: 'border-card-edge bg-oak-raised text-ink-faded hover:border-ink-pencil hover:text-ink'}"
				disabled={approval.is_expired}
				onclick={toggleExpanded}
				aria-label={actionType === 'delete' ? 'View details' : 'Edit'}
				title={actionType === 'delete' ? 'View details' : 'Edit'}
				aria-expanded={expanded}
			>
				{#if actionType === 'delete'}
					<Eye size={18} />
				{:else}
					<Pencil size={18} />
				{/if}
			</button>

			<!-- Reject Button -->
			<button
				type="button"
				class="{ROW_BUTTON} border-card-edge bg-oak-raised text-ink-faded hover:border-ink-pencil hover:text-ink"
				disabled={isProcessing || approval.is_expired}
				onclick={handleReject}
				aria-label="Reject"
				title="Reject"
			>
				{#if processingAction === 'reject'}
					<span
						class="h-4 w-4 rounded-round border-2 border-current border-t-transparent motion-safe:animate-spin"
					></span>
				{:else}
					<X size={18} />
				{/if}
			</button>

			<!-- Approve Button: the action, so brass; filled once your edits are in -->
			<button
				type="button"
				class="{ROW_BUTTON} {expanded && hasModifications
					? 'border-brass-fill bg-brass-fill text-on-brass hover:bg-brass-fill/90'
					: 'border-[1.5px] border-brass-ink text-brass-ink hover:bg-brass-ink/10'}"
				disabled={isProcessing || approval.is_expired}
				onclick={handleApprove}
				aria-label={expanded && hasModifications ? 'Approve with your changes' : 'Approve'}
				title={expanded && hasModifications ? 'Apply your edits and approve' : 'Approve action'}
			>
				{#if processingAction === 'approve'}
					<span
						class="h-4 w-4 rounded-round border-2 border-current border-t-transparent motion-safe:animate-spin"
					></span>
				{:else}
					<Check size={18} />
				{/if}
			</button>
		</div>
	</div>

	<!-- Expanded Content -->
	{#if expanded}
		<div
			class="border-t border-ruled-line bg-oak-raised px-lg py-md"
			transition:slide={{ duration: 200 }}
		>
			{#if actionType === 'create'}
				{#if approval.tool_name === 'create_item'}
					<!-- Create Item: Full editable form -->
					<div class="space-y-md">
						<ItemCoreFields
							bind:name={editedName}
							bind:quantity={editedQuantity}
							bind:description={editedDescription}
							size="sm"
							disabled={isProcessing}
							idPrefix="create-{approval.id}"
						/>

						<LocationSelector
							bind:value={editedLocationId}
							size="sm"
							disabled={isProcessing}
							idPrefix="create-{approval.id}"
							fallbackDisplay={approval.display_info?.location ?? 'No location'}
						/>

						<TagSelector
							selectedIds={editedTagIds}
							size="sm"
							disabled={isProcessing}
							onToggle={toggleTag}
						/>

						<ItemExtendedFields
							bind:manufacturer={editedManufacturer}
							bind:modelNumber={editedModelNumber}
							bind:serialNumber={editedSerialNumber}
							bind:purchasePrice={editedPurchasePrice}
							bind:purchaseFrom={editedPurchaseFrom}
							bind:notes={editedNotes}
							expanded={showExtendedFields}
							size="sm"
							disabled={isProcessing}
							idPrefix="create-{approval.id}"
							onToggle={toggleExtendedFieldsPanel}
						/>
					</div>
				{:else}
					<!-- Create Tag/Location: Restricted form (Name + Description only) -->
					<div class="space-y-md">
						<div>
							<label for="create-name-{approval.id}" class="label-sm">Name</label>
							<input
								type="text"
								id="create-name-{approval.id}"
								bind:value={editedName}
								placeholder="Name"
								class="input-sm font-record"
								disabled={isProcessing}
							/>
						</div>

						<div>
							<label for="create-desc-{approval.id}" class="label-sm">Description</label>
							<textarea
								id="create-desc-{approval.id}"
								bind:value={editedDescription}
								placeholder="Optional description"
								rows="2"
								class="input-sm resize-none font-record"
								disabled={isProcessing}
							></textarea>
						</div>
					</div>
				{/if}
			{:else if approval.display_info?.summary}
				<!-- Lend / return / gone: the sentence in the header is the whole change -->
				<p class="text-label text-ink-faded">
					{approval.display_info.summary}. Approve to apply it, or reject.
				</p>
			{:else if actionType === 'update'}
				<!-- Update Entity: Using extracted UpdateFieldEditor component -->
				<UpdateFieldEditor
					{fieldsBeingChanged}
					idPrefix="update-{approval.id}"
					disabled={isProcessing}
					displayInfo={approval.display_info}
					fallbackLocationId={approval.parameters.location_id as string}
					bind:name={editedName}
					bind:quantity={editedQuantity}
					bind:description={editedDescription}
					bind:notes={editedNotes}
					bind:locationId={editedLocationId}
					bind:tagIds={editedTagIds}
					bind:manufacturer={editedManufacturer}
					bind:modelNumber={editedModelNumber}
					bind:serialNumber={editedSerialNumber}
					bind:purchasePrice={editedPurchasePrice}
					bind:purchaseFrom={editedPurchaseFrom}
					bind:color={editedColor}
					bind:parentId={editedParentId}
					onToggleTag={toggleTag}
				/>
			{:else if actionType === 'delete'}
				<!-- Delete Entity: Read-only verification -->
				<div class="space-y-sm">
					<p class="text-label text-ink-faded">
						Delete this {entityType}? This can't be undone.
					</p>
					<ul
						class="divide-y divide-ruled-line rounded-card border border-late-red bg-card-stock px-md py-hairline text-label"
					>
						{#if approval.display_info?.target_name || approval.display_info?.item_name}
							<li class="grid min-h-[36px] grid-cols-[90px_1fr] items-center gap-sm">
								<span class="capitalize text-ink-faded">{entityType}</span>
								<span class="font-record text-typed-entry text-ink"
									>{approval.display_info.target_name ?? approval.display_info.item_name}</span
								>
							</li>
						{/if}
						{#if approval.display_info?.asset_id}
							<li class="grid min-h-[36px] grid-cols-[90px_1fr] items-center gap-sm">
								<span class="text-ink-faded">Asset ID</span>
								<span class="font-record text-call-number text-ink"
									>{approval.display_info.asset_id}</span
								>
							</li>
						{/if}
						{#if approval.display_info?.location}
							<li class="grid min-h-[36px] grid-cols-[90px_1fr] items-center gap-sm">
								<span class="text-ink-faded">Location</span>
								<span class="text-ink">{approval.display_info.location}</span>
							</li>
						{/if}
						{#if !approval.display_info?.target_name && !approval.display_info?.item_name}
							<li class="grid min-h-[36px] grid-cols-[90px_1fr] items-center gap-sm">
								<span class="capitalize text-ink-faded">{entityType} ID</span>
								<span class="break-all font-record text-call-number text-ink">{entityIdParam}</span>
							</li>
						{/if}
					</ul>
				</div>
			{/if}
		</div>
	{/if}
</div>
