import { describe, it, expect } from 'vitest'
import {
  defaultVisibility,
  visibilityCondition,
  visibilitySql,
  canMutate,
  ScopeUser,
} from '../src/common/family-scope'

const admin: ScopeUser = { sub: 'admin-1', role: 'ADMIN', familyId: null }
const groupA: ScopeUser = { sub: 'user-a', role: 'MEMBER', familyId: 'family-a' }
const groupB: ScopeUser = { sub: 'user-b', role: 'MEMBER', familyId: 'family-b' }
const noGroup: ScopeUser = { sub: 'user-x', role: 'MEMBER', familyId: null }

describe('defaultVisibility', () => {
  it('有家庭组 → FAMILY', () => {
    expect(defaultVisibility('f1')).toBe('FAMILY')
  })

  it('无家庭组 → PRIVATE', () => {
    expect(defaultVisibility(null)).toBe('PRIVATE')
    expect(defaultVisibility(undefined)).toBe('PRIVATE')
  })
})

describe('visibilityCondition', () => {
  it('管理员不受限', () => {
    expect(visibilityCondition('m', admin)).toBeNull()
  })

  it('组内用户：PUBLIC 或 自己 或 同组 FAMILY', () => {
    const c = visibilityCondition('m', groupA)!
    expect(c.sql).toContain("m.visibility = 'PUBLIC'")
    expect(c.sql).toContain('m.uploaded_by = :scopeUserId')
    expect(c.sql).toContain("m.visibility = 'FAMILY' AND m.family_id = :scopeFamilyId")
    expect(c.params).toEqual({ scopeUserId: 'user-a', scopeFamilyId: 'family-a' })
  })

  it('无组用户：仅 PUBLIC 或自己，不含组织条件', () => {
    const c = visibilityCondition('m', noGroup)!
    expect(c.sql).toContain("m.visibility = 'PUBLIC'")
    expect(c.sql).toContain('m.uploaded_by = :scopeUserId')
    expect(c.sql).not.toContain('family_id')
    expect(c.params).toEqual({ scopeUserId: 'user-x' })
  })

  it('组 A 与组 B 生成的 familyId 不同', () => {
    const a = visibilityCondition('m', groupA)!
    const b = visibilityCondition('m', groupB)!
    expect(a.params.scopeFamilyId).not.toBe(b.params.scopeFamilyId)
  })
})

describe('visibilitySql（原生 SQL 场景）', () => {
  it('管理员返回恒真条件', () => {
    const v = visibilitySql(admin)
    expect(v.sql).toBe('1=1')
    expect(v.params).toEqual([])
  })

  it('组内用户参数为 [uid, familyId]', () => {
    const v = visibilitySql(groupA)
    expect(v.params).toEqual(['user-a', 'family-a'])
  })

  it('无组用户参数只含 uid', () => {
    const v = visibilitySql(noGroup)
    expect(v.params).toEqual(['user-x'])
    expect(v.sql).not.toContain('family_id')
  })
})

describe('canMutate', () => {
  it('上传者本人可改', () => {
    expect(canMutate(groupA, 'user-a')).toBe(true)
  })

  it('同组他人不可改', () => {
    expect(canMutate(groupA, 'user-b')).toBe(false)
  })

  it('管理员可改任意', () => {
    expect(canMutate(admin, 'user-a')).toBe(true)
  })

  it('无上传者信息时非管理员不可改', () => {
    expect(canMutate(noGroup, null)).toBe(false)
    expect(canMutate(admin, null)).toBe(true)
  })
})
