export type SignInTab = "new" | "sign in";

/** How the sign-in dialog opens: on which tab, and with what it has to say, as when Google has just found an account. */
export interface SignInStart {
  tab: SignInTab;
  email?: string;
  note?: string;
  /** The note is that the account exists, which Sign In Instead answers. */
  taken?: boolean;
}
