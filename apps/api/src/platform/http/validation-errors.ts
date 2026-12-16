import { Elysia } from "elysia";

/**
 * Elysia's default answer to a request that fails validation is a JSON dump with the
 * rejected value (`found`, which for login includes the password that was sent) and the
 * schema that rejected it. Say only that the request was invalid; the status stays 422.
 * Module-level handlers run first, so their own errors are untouched.
 */
export const validationErrorsPlugin = new Elysia({ name: "validation-errors" }).onError(
  { as: "global" },
  ({ code, set }) => {
    if (code === "VALIDATION") {
      set.status = 422;
      return { error: "Invalid request" };
    }
  },
);
