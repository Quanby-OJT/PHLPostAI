import { getSession } from "@/services/better-auth/auth-server"
import { LoginForm } from "@/features/auth/login/components/login-form"
import { SignedInNotice } from "@/features/auth/login/components/signed-in-notice"

export default async function LoginPage() {
	// An existing session is named here, not redirected away, so the person can sign out
	// and sign in as someone else (a stale cookie otherwise hides the form).
	const session = await getSession()
	if (session) {
		return (
			<section className="flex flex-1 flex-col items-center justify-center">
				<SignedInNotice email={session.user.email} name={session.user.name} />
			</section>
		)
	}

	return (
		<section className="flex flex-1 flex-col items-center justify-center">
			<LoginForm className="w-full" />
		</section>
	)
}
