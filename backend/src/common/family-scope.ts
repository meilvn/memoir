/**
 * 可见性判定，所有查询共用此口径，避免各处实现不一致。
 *
 * 规则：
 *   ADMIN        → 全部可见
 *   PUBLIC       → 所有人可见
 *   FAMILY       → 同组成员 + 自己
 *   PRIVATE      → 仅上传者本人
 */

export type Visibility = 'PRIVATE' | 'FAMILY' | 'PUBLIC'

export interface ScopeUser {
  sub: string
  role: string
  familyId?: string | null
}

/** 上传时的默认可见性：有组则组内共享，无组则仅自己可见 */
export function defaultVisibility(familyId?: string | null): Visibility {
  return familyId ? 'FAMILY' : 'PRIVATE'
}

/**
 * 生成 WHERE 条件片段。
 * 返回 null 表示无任何限制（ADMIN），调用方跳过该条件。
 */
export function visibilityCondition(
  alias: string,
  user: ScopeUser,
): { sql: string; params: Record<string, any> } | null {
  if (user.role === 'ADMIN') return null

  const parts = [`${alias}.visibility = 'PUBLIC'`, `${alias}.uploaded_by = :scopeUserId`]
  const params: Record<string, any> = { scopeUserId: user.sub }

  if (user.familyId) {
    parts.push(`(${alias}.visibility = 'FAMILY' AND ${alias}.family_id = :scopeFamilyId)`)
    params.scopeFamilyId = user.familyId
  }

  return { sql: `(${parts.join(' OR ')})`, params }
}

/** 把可见性条件套到 QueryBuilder 上 */
export function applyVisibility(qb: any, alias: string, user: ScopeUser) {
  const cond = visibilityCondition(alias, user)
  if (cond) qb.andWhere(cond.sql, cond.params)
  return qb
}

/** 对原生 SQL 生成附加条件，params 会被合并进调用方参数 */
export function visibilitySql(user: ScopeUser): { sql: string; params: any[] } {
  if (user.role === 'ADMIN') return { sql: '1=1', params: [] }
  if (user.familyId) {
    return {
      sql: "(visibility = 'PUBLIC' OR uploaded_by = ? OR (visibility = 'FAMILY' AND family_id = ?))",
      params: [user.sub, user.familyId],
    }
  }
  return {
    sql: "(visibility = 'PUBLIC' OR uploaded_by = ?)",
    params: [user.sub],
  }
}

/** 是否可修改/删除：上传者本人或管理员 */
export function canMutate(user: ScopeUser, uploadedBy: string | null | undefined): boolean {
  return user.role === 'ADMIN' || uploadedBy === user.sub
}
