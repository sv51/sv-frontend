import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

if (!process.env.GITHUB_ID || !process.env.GITHUB_SECRET) {
  throw new Error(
    "Missing GitHub OAuth credentials. Please set GITHUB_ID and GITHUB_SECRET in .env.local"
  );
}

if (!process.env.NEXTAUTH_SECRET) {
  throw new Error("Missing NEXTAUTH_SECRET in .env.local");
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  // @ts--expect-error - NextAuth types for v5 beta can be quirky
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    GitHub({
      clientId: process.env.GITHUB_ID,
      clientSecret: process.env.GITHUB_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
  ],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      // Allow sign in
      return true;
    },
    async jwt({ token, profile, account }) {
      if (profile) {
        token.id = profile.id || profile.sub;
        token.githubUsername = (profile as { login?: string }).login || "";
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.name = token.name;
      }
      return session;
    },
  },
  trustHost: true,
});
