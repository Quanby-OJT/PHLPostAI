"use client"

import Link from "next/link"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

interface SignedInNoticeProps {
	email: string
	name?: string | null
}

/**
 * Shown on /login when a session already exists. Instead of redirecting, it names the
 * signed-in account so the person can sign out and sign in as someone else.
 */
export function SignedInNotice({ email, name }: Readonly<SignedInNoticeProps>) {
	const signOut = useSignOutMutation()

	return (
		<Card className="w-full max-w-md">
			<CardContent className="flex flex-col gap-4 p-6 md:p-8">
				<h1 className="text-center text-2xl font-bold">You are already signed in</h1>
				<p className="text-muted-foreground text-center text-sm">
					Signed in as <span className="text-foreground font-medium">{name ? `${name} (${email})` : email}</span>
				</p>
				<Button render={<Link href="/" />} nativeButton={false}>
					Continue
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={signOut.isPending}
					onClick={() => signOut.mutate()}
				>
					{signOut.isPending ? "Signing out..." : "Sign out"}
				</Button>
			</CardContent>
		</Card>
	)
}
