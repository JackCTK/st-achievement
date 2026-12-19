import { t } from "elysia";

export const INT32_MIN = -2147483648;
export const INT32_MAX = 2147483647;

/**
 * An integer that fits a proto `int32`. Use it for every response field the
 * matching .proto declares as int32: protobuf silently wraps larger values, so
 * schema-drift.test.ts requires these bounds on the JSON side.
 */
export const Int32 = () => t.Integer({ minimum: INT32_MIN, maximum: INT32_MAX });
