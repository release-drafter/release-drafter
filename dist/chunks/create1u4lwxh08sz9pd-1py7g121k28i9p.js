import { _t as throwOnDefault, tt as unreadErrors } from "./config.js";
// \0~arktype/create1u4lwxh08sz9pd-1py7g121k28i9p
var create1u4lwxh08sz9pd = (allows, transform) => {
	let validator = (data, pipedFromCtx, onFail) => allows(data) ? transform ? transform(data) : data : unreadErrors(allows, data, pipedFromCtx ? (errors) => pipedFromCtx.piped(errors) : onFail);
	return validator.assert = (data, pipedFromCtx) => validator(data, pipedFromCtx, throwOnDefault), validator.allows = allows, validator;
};
export { create1u4lwxh08sz9pd as t };
