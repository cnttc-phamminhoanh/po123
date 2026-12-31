import { config } from './config.mjs';
import { query } from './db.mjs';
import { hashPassword, verifyPassword } from './password.mjs';
import {
  SQL_AUTH_ACTIVE_ADMIN_COUNT,
  SQL_AUTH_SCHEMA,
  SQL_AUTH_USER_COUNT,
  SQL_AUTH_USER_BY_ID,
  SQL_AUTH_USER_BY_NAME,
  SQL_AUTH_USER_DELETE,
  SQL_AUTH_USER_INSERT,
  SQL_AUTH_USER_LIST,
  SQL_AUTH_USER_SET_ACTIVE,
  SQL_AUTH_USER_SET_NAME,
  SQL_AUTH_USER_SET_PASSWORD,
  SQL_AUTH_USER_SET_ROLE,
  SQL_EMP_BY_NO,
} from './sql.mjs';

export class UserError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'UserError';
    this.code = code;
    this.status = status;
  }
}

const ROLE_VALUES = new Set(['admin', 'user']);
const EMP_NO_PATTERN = /^[A-Za-z0-9._-]{1,20}$/;
const DISPLAY_NAME_MAX = 100;

const toPublicUser = (row) => ({
  id: row.id,
  username: row.username,
  empNo: row.emp_no ?? null,
  empName: row.emp_name ?? null,
  role: row.role,
  active: Boolean(row.is_active),
  createdAt: row.created_at,
  updatedAt: row.updated_at ?? null,
});

const toAuthUser = (row) => ({
  id: row.id,
  username: row.username,
  empNo: row.emp_no ?? null,
  empName: row.emp_name ?? null,
  role: row.role,
  password_hash: row.password_hash,
});

let schemaPromise = null;

export const ensureAuthSchema = () => {
  if (!schemaPromise) {
    schemaPromise = query(SQL_AUTH_SCHEMA).catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
};

const createBootstrapAdmin = async () => {
  await ensureAuthSchema();
  if (!config.auth.username || !config.auth.password) return;
  const rows = await query(SQL_AUTH_USER_COUNT);
  if (Number(rows[0]?.total ?? 0) > 0) return;
  const passwordHash = await hashPassword(config.auth.password);
  await query(SQL_AUTH_USER_INSERT, {
    username: config.auth.username,
    emp_no: null,
    emp_name: null,
    password_hash: passwordHash,
    role: 'admin',
  });
};

let bootstrapPromise = null;

/** Tạo admin đầu tiên từ AUTH_USER/AUTH_PASSWORD nếu bảng còn trống. */
export const ensureUsersReady = () => {
  if (!bootstrapPromise) {
    bootstrapPromise = createBootstrapAdmin().catch((error) => {
      bootstrapPromise = null;
      throw error;
    });
  }
  return bootstrapPromise;
};

export const findUserByUsername = async (username) => {
  const rows = await query(SQL_AUTH_USER_BY_NAME, { username });
  return rows[0] ?? null;
};

export const findUserById = async (id) => {
  const rows = await query(SQL_AUTH_USER_BY_ID, { id });
  return rows[0] ?? null;
};

export const authenticate = async (username, password) => {
  const row = await findUserByUsername(username);
  if (!row || !row.is_active) return null;
  const valid = await verifyPassword(password, row.password_hash);
  return valid ? toAuthUser(row) : null;
};

export const listUsers = async () => {
  const rows = await query(SQL_AUTH_USER_LIST);
  return rows.map(toPublicUser);
};

export const countActiveAdmins = async () => {
  const rows = await query(SQL_AUTH_ACTIVE_ADMIN_COUNT);
  return Number(rows[0]?.total ?? 0);
};

/** Tìm nhân viên trong bảng bas_emp theo mã nhân viên. */
export const findEmployee = async (empNo) => {
  const rows = await query(SQL_EMP_BY_NO, { emp_no: empNo });
  return rows[0] ?? null;
};

const assertEmpNo = (empNo) => {
  if (!EMP_NO_PATTERN.test(empNo)) {
    throw new UserError(
      'BAD_EMP_NO',
      'Mã nhân viên không hợp lệ.',
    );
  }
};

const assertPassword = (password) => {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new UserError(
      'BAD_PASSWORD',
      'Mật khẩu phải dài từ 8 đến 128 ký tự.',
    );
  }
};

/**
 * Chuẩn hoá tên hiển thị.
 * - required = false: bỏ trống thì trả về null (admin tạo nhanh, người dùng tự cập nhật sau).
 * - required = true: bắt buộc 2-100 ký tự.
 */
const normalizeDisplayName = (value, { required = false } = {}) => {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (!name) {
    if (required) {
      throw new UserError('BAD_DISPLAY_NAME', 'Vui lòng nhập tên hiển thị (2-100 ký tự).');
    }
    return null;
  }
  if (name.length < 2 || name.length > DISPLAY_NAME_MAX) {
    throw new UserError(
      'BAD_DISPLAY_NAME',
      'Tên hiển thị phải dài từ 2 đến 100 ký tự.',
    );
  }
  return name;
};

/**
 * Tạo tài khoản.
 * - Mã có trong bas_emp: giữ nguyên cách làm cũ (username = mã, tên lấy từ bảng nhân viên).
 * - Mã không có trong bas_emp: vẫn tạo được (người ngoài công ty), cần tên hiển thị.
 *   Khi đó emp_no để trống, emp_name là tên đã nhập — lịch sử upload vẫn đầy đủ.
 */
export const createUser = async ({ empNo, username, password, role, displayName }) => {
  const cleanEmpNo = String(empNo ?? username ?? '').trim().toUpperCase();
  assertEmpNo(cleanEmpNo);
  assertPassword(password);
  const cleanRole = String(role ?? 'user').trim().toLowerCase();
  if (!ROLE_VALUES.has(cleanRole)) {
    throw new UserError('BAD_ROLE', 'Vai trò chỉ có thể là admin hoặc user.');
  }

  await ensureUsersReady();
  const existing = await findUserByUsername(cleanEmpNo);
  if (existing) {
    throw new UserError(
      'USER_EXISTS',
      'Mã này đã có tài khoản.',
      409,
    );
  }

  const employee = await findEmployee(cleanEmpNo);
  const isEmployee = Boolean(employee && employee.emp_name);
  const empNoToStore = isEmployee ? employee.emp_no : null;
  const empNameToStore = isEmployee
    ? employee.emp_name
    : normalizeDisplayName(displayName);

  const passwordHash = await hashPassword(password);
  const rows = await query(SQL_AUTH_USER_INSERT, {
    username: isEmployee ? employee.emp_no : cleanEmpNo,
    emp_no: empNoToStore,
    emp_name: empNameToStore,
    password_hash: passwordHash,
    role: cleanRole,
  });
  return toPublicUser(rows[0]);
};

export const updateUser = async (id, patch) => {
  const current = await findUserById(id);
  if (!current) {
    throw new UserError('USER_NOT_FOUND', 'Không tìm thấy tài khoản.', 404);
  }

  const nextRole = patch.role === undefined
    ? current.role
    : String(patch.role).trim().toLowerCase();
  if (!ROLE_VALUES.has(nextRole)) {
    throw new UserError('BAD_ROLE', 'Vai trò chỉ có thể là admin hoặc user.');
  }

  const nextActive = patch.active === undefined
    ? Boolean(current.is_active)
    : Boolean(patch.active);

  if (
    current.role === 'admin' &&
    current.is_active &&
    (!nextActive || nextRole !== 'admin')
  ) {
    const admins = await countActiveAdmins();
    if (admins <= 1) {
      throw new UserError(
        'LAST_ADMIN',
        'Không thể khóa hoặc hạ quyền quản trị viên cuối cùng.',
        409,
      );
    }
  }

  let latest = current;
  if (patch.role !== undefined) {
    const rows = await query(SQL_AUTH_USER_SET_ROLE, {
      id,
      role: nextRole,
    });
    latest = rows[0] ?? latest;
  }
  if (patch.active !== undefined) {
    const rows = await query(SQL_AUTH_USER_SET_ACTIVE, {
      id,
      is_active: nextActive ? 1 : 0,
    });
    latest = rows[0] ?? latest;
  }
  if (patch.password !== undefined) {
    assertPassword(patch.password);
    const passwordHash = await hashPassword(patch.password);
    const rows = await query(SQL_AUTH_USER_SET_PASSWORD, {
      id,
      password_hash: passwordHash,
    });
    latest = rows[0] ?? latest;
  }
  return toPublicUser(latest);
};

/**
 * Người dùng tự đổi mật khẩu của mình.
 * Bắt buộc nhập đúng mật khẩu hiện tại, mật khẩu mới phải khác mật khẩu cũ.
 * Trả về bản ghi mới nhất để route cấp lại phiên đăng nhập.
 */
export const changeOwnPassword = async (id, currentPassword, newPassword) => {
  const row = await findUserById(id);
  if (!row || !row.is_active) {
    throw new UserError('USER_NOT_FOUND', 'Không tìm thấy tài khoản.', 404);
  }

  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw new UserError('BAD_CURRENT_PASSWORD', 'Vui lòng nhập mật khẩu hiện tại.');
  }

  const valid = await verifyPassword(currentPassword, row.password_hash);
  if (!valid) {
    throw new UserError(
      'WRONG_CURRENT_PASSWORD',
      'Mật khẩu hiện tại không đúng.',
      401,
    );
  }

  assertPassword(newPassword);
  const reused = await verifyPassword(newPassword, row.password_hash);
  if (reused) {
    throw new UserError(
      'SAME_PASSWORD',
      'Mật khẩu mới phải khác mật khẩu hiện tại.',
    );
  }

  const passwordHash = await hashPassword(newPassword);
  await query(SQL_AUTH_USER_SET_PASSWORD, { id, password_hash: passwordHash });
  return findUserById(id);
};

/** Người dùng tự cập nhật tên hiển thị (chỉ dùng cho tài khoản ngoài công ty). */
export const updateOwnDisplayName = async (id, displayName) => {
  const row = await findUserById(id);
  if (!row || !row.is_active) {
    throw new UserError('USER_NOT_FOUND', 'Không tìm thấy tài khoản.', 404);
  }
  if (row.emp_no) {
    throw new UserError(
      'EMPLOYEE_NAME_LOCKED',
      'Tài khoản nhân viên lấy tên từ bảng nhân viên nên không đổi tên tại đây.',
      409,
    );
  }
  const name = normalizeDisplayName(displayName, { required: true });
  await query(SQL_AUTH_USER_SET_NAME, { id, emp_name: name });
  return findUserById(id);
};

/** Admin xóa tài khoản. Chặn tự xóa chính mình và xóa quản trị viên cuối cùng. */
export const deleteUser = async (id, actorId) => {
  const target = await findUserById(id);
  if (!target) {
    throw new UserError('USER_NOT_FOUND', 'Không tìm thấy tài khoản.', 404);
  }
  if (Number(id) === Number(actorId)) {
    throw new UserError(
      'SELF_DELETE',
      'Không thể xóa tài khoản đang đăng nhập. Hãy nhờ quản trị viên khác xóa.',
      409,
    );
  }
  if (target.role === 'admin' && Boolean(target.is_active)) {
    const admins = await countActiveAdmins();
    if (admins <= 1) {
      throw new UserError(
        'LAST_ADMIN',
        'Không thể xóa quản trị viên cuối cùng.',
        409,
      );
    }
  }
  await query(SQL_AUTH_USER_DELETE, { id });
  return { id };
};
