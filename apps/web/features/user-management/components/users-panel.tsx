"use client"

import { useMemo, useState } from "react"
import {
	Add01Icon,
	Cancel01Icon,
	Key01Icon,
	Mail01Icon,
	MoreHorizontalIcon,
	Search01Icon,
	StopIcon,
	UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"
import { Avatar, AvatarFallback } from "@/core/components/ui/avatar"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import {
	Drawer,
	DrawerContent,
	DrawerDescription,
	DrawerFooter,
	DrawerHeader,
	DrawerTitle,
} from "@/core/components/ui/drawer"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/core/components/ui/empty"
import { Field, FieldLabel } from "@/core/components/ui/field"
import { Input } from "@/core/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/core/components/ui/input-group"
import { ScrollArea } from "@/core/components/ui/scroll-area"
import { Skeleton } from "@/core/components/ui/skeleton"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/core/components/ui/toggle-group"
import { useIsMobile } from "@/core/hooks/use-mobile"
import { useRateLimitToast } from "@/core/hooks/use-rate-limit-toast"
import {
	useAssignRoleMutation,
	useCreateUserMutation,
	useRemoveRoleMutation,
	useResetSecondFactorMutation,
	useRolesQuery,
	useSetUserDisabledMutation,
	useUsersQuery,
} from "@/features/user-management/api/rbac.hooks"

type PendingAction = { kind: "disable" | "reset"; userId: string; email: string }
type StatusFilter = "all" | "active" | "disabled"

function initialsOf(name: string | null, email: string): string {
	const source = (name ?? "").trim() || email
	const parts = source.split(/[\s@.]+/).filter(Boolean)
	return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts[1]?.[0] ?? "") : "")).toUpperCase()
}

export function UsersPanel() {
	const { data: users, isLoading, isError, error } = useUsersQuery()
	const { data: roles } = useRolesQuery()
	const assignRole = useAssignRoleMutation()
	const removeRole = useRemoveRoleMutation()
	const createUser = useCreateUserMutation()
	const setDisabled = useSetUserDisabledMutation()
	const resetSecondFactor = useResetSecondFactorMutation()
	const isMobile = useIsMobile()
	const [addOpen, setAddOpen] = useState(false)
	const [newName, setNewName] = useState("")
	const [newEmail, setNewEmail] = useState("")
	const [newRoleNames, setNewRoleNames] = useState<string[]>([])
	const [query, setQuery] = useState("")
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
	/** A destructive action waiting for confirmation in the dialog. */
	const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)

	function confirmPendingAction() {
		if (!pendingAction) return
		const { kind, userId, email } = pendingAction
		setPendingAction(null)
		if (kind === "disable") {
			setDisabled.mutate(
				{ userId, disabled: true },
				{
					onSuccess: () =>
						toast.success(`Disabled ${email}`, {
							description: "Their sessions have ended and they cannot sign in until re-enabled.",
						}),
					onError: error =>
						toast.error(error instanceof Error ? error.message : "Failed to disable user"),
				}
			)
			return
		}
		resetSecondFactor.mutate(userId, {
			onSuccess: () =>
				toast.success(`Second factor reset for ${email}`, {
					description: "They will set up an authenticator app at next sign-in.",
				}),
			onError: error =>
				toast.error(error instanceof Error ? error.message : "Failed to reset second factor"),
		})
	}

	function toggleNewRole(roleName: string, checked: boolean) {
		setNewRoleNames(current =>
			checked
				? current.includes(roleName)
					? current
					: [...current, roleName]
				: current.filter(name => name !== roleName)
		)
	}

	function resetAddForm() {
		setNewName("")
		setNewEmail("")
		setNewRoleNames([])
	}

	// ADM-1: the account is created with its roles and no password. The person is
	// emailed an invitation to set one, so no password is typed or shared here.
	function handleCreateUser(event: React.FormEvent) {
		event.preventDefault()
		createUser.mutate(
			{ name: newName.trim(), email: newEmail.trim(), roleNames: newRoleNames },
			{
				onSuccess: created => {
					toast.success(`Invitation sent to ${created.email}`, {
						description: `Created with ${created.roles.join(", ")}. They set their own password from the email.`,
					})
					resetAddForm()
					setAddOpen(false)
				},
			}
		)
	}

	// Live 429 countdowns; keep only the triggering control disabled per window.
	const assignRateLimit = useRateLimitToast(assignRole.error, { toastId: "rbac-assign-role" })
	const removeRateLimit = useRateLimitToast(removeRole.error, { toastId: "rbac-remove-role" })

	const allRoleNames = useMemo(() => (roles ?? []).map(role => role.name), [roles])

	const visibleUsers = useMemo(() => {
		const needle = query.trim().toLowerCase()
		return (users ?? []).filter(user => {
			if (statusFilter === "active" && user.disabled) return false
			if (statusFilter === "disabled" && !user.disabled) return false
			if (!needle) return true
			return (
				(user.name ?? "").toLowerCase().includes(needle) ||
				user.email.toLowerCase().includes(needle)
			)
		})
	}, [users, query, statusFilter])

	const addForm = (
		<form
			id="create-user-form"
			onSubmit={handleCreateUser}
			className="flex flex-col gap-4"
			aria-label="Create user"
		>
			<div className="grid gap-3 sm:grid-cols-2">
				<div className="flex flex-col gap-1.5">
					<label htmlFor="new-user-name" className="text-sm font-medium">
						Name
					</label>
					<Input
						id="new-user-name"
						value={newName}
						onChange={event => setNewName(event.target.value)}
						required
						disabled={createUser.isPending}
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<label htmlFor="new-user-email" className="text-sm font-medium">
						Email
					</label>
					<Input
						id="new-user-email"
						type="email"
						value={newEmail}
						onChange={event => setNewEmail(event.target.value)}
						required
						disabled={createUser.isPending}
					/>
				</div>
			</div>
			<fieldset className="flex flex-col gap-2">
				<legend className="flex w-full items-center justify-between text-sm font-medium">
					<span>Roles</span>
					<span className="text-muted-foreground text-xs font-normal">
						{newRoleNames.length} selected
					</span>
				</legend>
				<ScrollArea className="h-64 rounded-lg border">
					<div className="flex flex-col gap-0.5 p-1">
						{(roles ?? []).map(role => {
							const checked = newRoleNames.includes(role.name)
							return (
								<Field
									key={role.id}
									orientation="horizontal"
									className={`items-start gap-3 rounded-lg px-3 py-2 ${checked ? "bg-primary/5" : ""}`}
								>
									<Checkbox
										id={`new-user-role-${role.id}`}
										aria-label={role.name}
										checked={checked}
										onCheckedChange={value => toggleNewRole(role.name, value === true)}
										disabled={createUser.isPending}
									/>
									<div className="flex flex-col gap-0.5">
										<FieldLabel htmlFor={`new-user-role-${role.id}`} className="font-normal">
											{role.name}
										</FieldLabel>
										{role.description ? (
											<span className="text-muted-foreground text-xs">{role.description}</span>
										) : null}
									</div>
								</Field>
							)
						})}
					</div>
				</ScrollArea>
				<p className="text-muted-foreground text-xs">
					{(roles?.length ?? 0) > 5 ? `Scroll for ${(roles?.length ?? 0) - 5} more roles. ` : ""}
					At least one role is required.
				</p>
			</fieldset>
			{createUser.isError ? (
				<p className="text-destructive text-xs" role="alert">
					{createUser.error instanceof Error ? createUser.error.message : "Failed to create user"}
				</p>
			) : null}
		</form>
	)

	const addActions = (
		<>
			<Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
				Cancel
			</Button>
			<Button
				type="submit"
				form="create-user-form"
				disabled={createUser.isPending || newRoleNames.length === 0}
			>
				<HugeiconsIcon icon={Mail01Icon} strokeWidth={2} data-icon="inline-start" />
				{createUser.isPending ? "Sending invitation..." : "Send invitation"}
			</Button>
		</>
	)

	const addDescription =
		"They get an email invitation to set their own password. No password is typed or shared here."

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h2 className="text-lg font-semibold">Staff accounts</h2>
					<p className="text-muted-foreground text-sm">
						Create accounts, assign roles, and disable access. There is no public registration.
					</p>
				</div>
				<Button onClick={() => setAddOpen(true)}>
					<HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
					Add user
				</Button>
			</div>

			<div className="flex flex-wrap items-center gap-2">
				<InputGroup className="max-w-sm min-w-48 flex-1">
					<InputGroupAddon>
						<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
					</InputGroupAddon>
					<InputGroupInput
						aria-label="Search users"
						placeholder="Search by name or email"
						value={query}
						onChange={event => setQuery(event.target.value)}
					/>
				</InputGroup>
				<ToggleGroup
					variant="outline"
					aria-label="Filter by status"
					value={[statusFilter]}
					onValueChange={value => {
						const next = value[0]
						if (next === "all" || next === "active" || next === "disabled") setStatusFilter(next)
					}}
				>
					<ToggleGroupItem value="all">All</ToggleGroupItem>
					<ToggleGroupItem value="active">Active</ToggleGroupItem>
					<ToggleGroupItem value="disabled">Disabled</ToggleGroupItem>
				</ToggleGroup>
				{users ? (
					<span className="text-muted-foreground ml-auto text-sm">
						{visibleUsers.length} {visibleUsers.length === 1 ? "user" : "users"}
					</span>
				) : null}
			</div>

			{assignRole.isError && !assignRateLimit.isActive ? (
				<p className="text-destructive text-xs" role="alert">
					{assignRole.error instanceof Error ? assignRole.error.message : "Failed to assign role"}
				</p>
			) : null}
			{removeRole.isError && !removeRateLimit.isActive ? (
				<p className="text-destructive text-xs" role="alert">
					{removeRole.error instanceof Error ? removeRole.error.message : "Failed to remove role"}
				</p>
			) : null}
			{setDisabled.isError ? (
				<p className="text-destructive text-xs" role="alert">
					{setDisabled.error instanceof Error ? setDisabled.error.message : "Failed to update user"}
				</p>
			) : null}

			{isLoading ? (
				<div className="flex flex-col gap-2">
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-10 w-full" />
				</div>
			) : null}

			{isError ? (
				<p className="text-destructive text-sm">
					{error instanceof Error ? error.message : "Failed to load users"}
				</p>
			) : null}

			{users && users.length > 0 && visibleUsers.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>No users match</EmptyTitle>
						<EmptyDescription>Try a different name, email or status.</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : null}

			{visibleUsers.length > 0 ? (
				<div className="rounded-lg border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>User</TableHead>
								<TableHead>Roles</TableHead>
								<TableHead className="w-28">Status</TableHead>
								<TableHead className="w-16 text-right">Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{visibleUsers.map(user => {
								const assigned = new Set(user.roles)
								const available = allRoleNames.filter(name => !assigned.has(name))
								return (
									<TableRow key={user.id}>
										<TableCell className="align-middle">
											<div className="flex items-center gap-3">
												<Avatar>
													<AvatarFallback>{initialsOf(user.name, user.email)}</AvatarFallback>
												</Avatar>
												<div className="min-w-0">
													<div className="font-medium">{user.name ?? "—"}</div>
													<div className="text-muted-foreground truncate text-xs">{user.email}</div>
												</div>
											</div>
										</TableCell>
										<TableCell className="align-middle">
											<div className="flex flex-wrap items-center gap-1">
												{user.roles.map(roleName => (
													<Badge key={roleName} variant="secondary" className="gap-1 pr-1">
														{roleName}
														<button
															type="button"
															onClick={() => removeRole.mutate({ userId: user.id, roleName })}
															disabled={removeRole.isPending || removeRateLimit.isActive}
															className="hover:text-destructive inline-flex items-center"
															aria-label={`Remove ${roleName} from ${user.email}`}
														>
															<HugeiconsIcon
																icon={Cancel01Icon}
																strokeWidth={2}
																className="size-3"
															/>
														</button>
													</Badge>
												))}
												{user.roles.length === 0 ? (
													<span className="text-muted-foreground text-xs">No roles yet</span>
												) : null}
												<DropdownMenu>
													<DropdownMenuTrigger
														disabled={
															available.length === 0 ||
															assignRole.isPending ||
															assignRateLimit.isActive
														}
														aria-label={`Add role to ${user.email}`}
														render={
															<Button
																variant="outline"
																size="xs"
																className="border-dashed font-normal"
															/>
														}
													>
														<HugeiconsIcon
															icon={Add01Icon}
															strokeWidth={2}
															data-icon="inline-start"
														/>
														Role
													</DropdownMenuTrigger>
													<DropdownMenuContent align="start" className="w-56">
														<DropdownMenuGroup>
															<DropdownMenuLabel>Add role</DropdownMenuLabel>
															{available.map(name => (
																<DropdownMenuItem
																	key={name}
																	onClick={() =>
																		assignRole.mutate({ userId: user.id, roleName: name })
																	}
																>
																	{name}
																</DropdownMenuItem>
															))}
														</DropdownMenuGroup>
													</DropdownMenuContent>
												</DropdownMenu>
											</div>
										</TableCell>
										<TableCell className="align-middle">
											<span className="inline-flex items-center gap-1.5 text-sm">
												<span
													aria-hidden="true"
													className={`size-2 rounded-full ${user.disabled ? "bg-destructive" : "bg-green-600"}`}
												/>
												{user.disabled ? "Disabled" : "Active"}
											</span>
										</TableCell>
										<TableCell className="text-right align-middle">
											<DropdownMenu>
												<DropdownMenuTrigger
													aria-label={`Actions for ${user.email}`}
													render={<Button variant="ghost" size="icon-sm" />}
												>
													<HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
												</DropdownMenuTrigger>
												<DropdownMenuContent align="end" className="w-56">
													<DropdownMenuGroup>
														<DropdownMenuLabel>{user.name ?? user.email}</DropdownMenuLabel>
														<DropdownMenuItem
															disabled={resetSecondFactor.isPending}
															onClick={() =>
																setPendingAction({
																	kind: "reset",
																	userId: user.id,
																	email: user.email,
																})
															}
														>
															<HugeiconsIcon icon={Key01Icon} strokeWidth={2} />
															Reset second factor
														</DropdownMenuItem>
													</DropdownMenuGroup>
													<DropdownMenuSeparator />
													<DropdownMenuGroup>
														{user.disabled ? (
															<DropdownMenuItem
																disabled={setDisabled.isPending}
																onClick={() =>
																	setDisabled.mutate({ userId: user.id, disabled: false })
																}
															>
																<HugeiconsIcon icon={StopIcon} strokeWidth={2} />
																Enable user
															</DropdownMenuItem>
														) : (
															<DropdownMenuItem
																variant="destructive"
																disabled={setDisabled.isPending}
																onClick={() =>
																	setPendingAction({
																		kind: "disable",
																		userId: user.id,
																		email: user.email,
																	})
																}
															>
																<HugeiconsIcon icon={StopIcon} strokeWidth={2} />
																Disable user
															</DropdownMenuItem>
														)}
													</DropdownMenuGroup>
												</DropdownMenuContent>
											</DropdownMenu>
										</TableCell>
									</TableRow>
								)
							})}
						</TableBody>
					</Table>
				</div>
			) : null}

			{users && users.length === 0 ? (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} />
						</EmptyMedia>
						<EmptyTitle>No users found</EmptyTitle>
						<EmptyDescription>
							Users will appear here once an administrator provisions them.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : null}

			{isMobile ? (
				<Drawer open={addOpen} onOpenChange={setAddOpen}>
					<DrawerContent>
						<DrawerHeader className="group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
							<DrawerTitle>Add staff user</DrawerTitle>
							<DrawerDescription>{addDescription}</DrawerDescription>
						</DrawerHeader>
						<div className="max-h-[60vh] overflow-y-auto px-4">{addForm}</div>
						<DrawerFooter className="flex-col-reverse">{addActions}</DrawerFooter>
					</DrawerContent>
				</Drawer>
			) : (
				<Dialog open={addOpen} onOpenChange={setAddOpen}>
					<DialogContent className="sm:max-w-lg">
						<DialogHeader>
							<DialogTitle>Add staff user</DialogTitle>
							<DialogDescription>{addDescription}</DialogDescription>
						</DialogHeader>
						{addForm}
						<DialogFooter>{addActions}</DialogFooter>
					</DialogContent>
				</Dialog>
			)}

			<AlertDialog
				open={pendingAction !== null}
				onOpenChange={open => !open && setPendingAction(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{pendingAction?.kind === "reset"
								? `Reset second factor for ${pendingAction.email}?`
								: `Disable ${pendingAction?.email ?? "this user"}?`}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{pendingAction?.kind === "reset"
								? "Their authenticator app and recovery codes will be removed, their sessions will end, and they must set up two-step sign-in again at next sign-in."
								: "Their sessions will end immediately and they will not be able to sign in until re-enabled."}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant={pendingAction?.kind === "reset" ? "default" : "destructive"}
							onClick={confirmPendingAction}
						>
							{pendingAction?.kind === "reset" ? "Reset second factor" : "Disable user"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	)
}
