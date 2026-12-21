import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'thuan-my-qa-schedule-dev-secret-change-in-production';

export function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      department_id: user.department_id,
    },
    JWT_SECRET,
    { expiresIn: '12h' }
  );
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ message: 'Vui lòng đăng nhập để tiếp tục.' });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ message: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.' });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này.' });
    }
    return next();
  };
}

// Compute all department IDs accessible from a root department (inclusive of descendants)
export function getDescendantDepartmentIds(rootDepartmentId, allDepartments = []) {
  if (!rootDepartmentId) return [];
  const childrenByParent = new Map();
  allDepartments.forEach((d) => {
    if (!d.parent_id) return;
    if (!childrenByParent.has(d.parent_id)) childrenByParent.set(d.parent_id, []);
    childrenByParent.get(d.parent_id).push(d.id);
  });

  const result = [];
  const stack = [Number(rootDepartmentId)];
  const visited = new Set();
  while (stack.length) {
    const current = stack.pop();
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(current);
    const children = childrenByParent.get(current) || [];
    children.forEach((cid) => stack.push(cid));
  }
  return result;
}
