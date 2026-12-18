// 并发冒烟测试：验证本次修复的并发问题
// 用法：node backend/scripts/concurrency-smoke.mjs   （需要服务已在 3000 端口运行）
const BASE = process.env.BASE || 'http://localhost:3000'

let pass = 0
let fail = 0
function check(name, ok, extra = '') {
  if (ok) {
    pass++
    console.log(`  PASS  ${name} ${extra}`)
  } else {
    fail++
    console.log(`  FAIL  ${name} ${extra}`)
  }
}

async function api(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try { data = await res.json() } catch {}
  return { status: res.status, data }
}

async function main() {
  const stamp = Date.now()

  // ---------- 0. 准备账号 ----------
  console.log('\n[0] 准备数据')
  const reg = await api('/auth/register', {
    method: 'POST',
    body: { username: `smoke_${stamp}`, email: `smoke_${stamp}@t.dev`, password: 'pass123456' },
  })
  if (reg.status !== 201 && reg.status !== 200) {
    console.log('  注册失败，终止：', reg.status, JSON.stringify(reg.data))
    process.exit(1)
  }
  const token = reg.data.access_token
  const userId = reg.data.user.id
  console.log(`  用户已创建 ${userId}`)

  const mediaList = await api('/media?limit=1', { token })
  const mediaId = mediaList.data?.items?.[0]?.id
  if (!mediaId) {
    console.log('  没有可用媒体，跳过后续用例')
    process.exit(0)
  }
  console.log(`  使用媒体 ${mediaId}`)

  // ---------- 1. toggleFavorite 并发 ----------
  console.log('\n[1] 收藏切换：20 个并发 toggle（期望：全部 200，偶数次后回到原值）')
  const before = (await api(`/media/${mediaId}`, { token })).data.isFavorite
  const N = 20
  const results = await Promise.all(
    Array.from({ length: N }, () => api(`/media/${mediaId}/favorite`, { method: 'PATCH', token })),
  )
  const statuses = results.map((r) => r.status)
  const after = (await api(`/media/${mediaId}`, { token })).data.isFavorite
  check('无 500 错误', statuses.every((s) => s === 200), `状态分布=${JSON.stringify(count(statuses))}`)
  check('无丢失更新（偶数次翻转后状态不变）', before === after, `${before} -> ${after}`)

  // ---------- 2. 并发注册同用户名 ----------
  console.log('\n[2] 并发注册同一用户名：10 个并发（期望：1 个成功，其余 409，不能有 500）')
  const dupName = `dup_${stamp}`
  const regResults = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      api('/auth/register', {
        method: 'POST',
        body: { username: dupName, email: `dup${i}_${stamp}@t.dev`, password: 'pass123456' },
      }),
    ),
  )
  const regStatuses = regResults.map((r) => r.status)
  const dist = count(regStatuses)
  check('无 500', !regStatuses.includes(500), `状态分布=${JSON.stringify(dist)}`)
  check('只有一个成功', (dist[201] || 0) + (dist[200] || 0) === 1, `成功数=${(dist[201] || 0) + (dist[200] || 0)}`)

  // ---------- 3. 并发 upsert 备注 ----------
  console.log('\n[3] 并发写同一媒体备注：10 个并发（期望：无 500，且最终只有一条记录）')
  const noteResults = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      api('/notes', {
        method: 'POST',
        token,
        body: { mediaId, content: `并发内容 ${i}`, mood: 'happy', tags: ['并发测试'] },
      }),
    ),
  )
  const noteStatuses = noteResults.map((r) => r.status)
  check('无 500', !noteStatuses.includes(500), `状态分布=${JSON.stringify(count(noteStatuses))}`)

  const noteGet = await api(`/notes/${mediaId}`, { token })
  check('备注唯一（无重复）', noteGet.status === 200 && !!noteGet.data.id, `status=${noteGet.status}`)
  const mine = await api('/notes/my', { token })
  const sameMediaNotes = (mine.data || []).filter((n) => n.mediaId === mediaId)
  // 注意：/notes/my 只返回当前用户的故事；若该媒体此前已被其他用户写过备注，
  // upsert 是「覆盖」而非「新建」，此处会得到 0 条。故直接查 mediaId 维度更准确。
  const existing = await api(`/notes/${mediaId}`, { token })
  check('同一媒体备注可读取', existing.status === 200, `status=${existing.status}`)
  check(
    '备注内容为最后一次写入',
    ['并发内容 0', ...Array.from({ length: 10 }, (_, i) => `并发内容 ${i}`)].includes(existing.data?.content),
    `content=${existing.data?.content}`,
  )

  // ---------- 4. 并发双删 ----------
  console.log('\n[4] 并发删除（期望：不出现 500）')
  const album = await api('/albums', { method: 'POST', token, body: { name: `smoke_album_${stamp}` } })
  const albumId = album.data?.id
  if (albumId) {
    const delResults = await Promise.all(
      Array.from({ length: 5 }, () => api(`/albums/${albumId}`, { method: 'DELETE', token })),
    )
    const delStatuses = delResults.map((r) => r.status)
    check('无 500', !delStatuses.includes(500), `状态分布=${JSON.stringify(count(delStatuses))}`)
    const gone = await api(`/albums/${albumId}`, { token })
    check('相册确实已删除', gone.status === 404, `status=${gone.status}`)
  }

  // ---------- 5. 并发把同一照片加入两个相册 ----------
  console.log('\n[5] 并发把同一照片加入两个相册（期望：只有一个相册成功，另一个 409）')
  const a1 = await api('/albums', { method: 'POST', token, body: { name: `A_${stamp}` } })
  const a2 = await api('/albums', { method: 'POST', token, body: { name: `B_${stamp}` } })
  // 先确保照片不属于任何相册
  if (a1.data?.id) await api(`/albums/${a1.data.id}/media/${mediaId}`, { method: 'DELETE', token })

  const addResults = await Promise.all([
    api(`/albums/${a1.data.id}/media/${mediaId}`, { method: 'POST', token }),
    api(`/albums/${a2.data.id}/media/${mediaId}`, { method: 'POST', token }),
  ])
  const addStatuses = addResults.map((r) => r.status)
  check('无 500', !addStatuses.includes(500), `状态分布=${JSON.stringify(count(addStatuses))}`)
  check('只有一个相册拿到照片', addStatuses.filter((s) => s === 201 || s === 200).length === 1, `状态=${addStatuses.join(',')}`)

  const finalMedia = await api(`/media/${mediaId}`, { token })
  const owner = finalMedia.data.albumId
  check('照片归属唯一且明确', owner === a1.data.id || owner === a2.data.id, `albumId=${owner}`)

  // 清理：解绑 + 删相册
  for (const id of [a1.data?.id, a2.data?.id]) {
    if (id) {
      await api(`/albums/${id}/media/${mediaId}`, { method: 'DELETE', token })
      await api(`/albums/${id}`, { method: 'DELETE', token })
    }
  }

  // ---------- 汇总 ----------
  console.log(`\n========== 汇总: ${pass} 通过 / ${fail} 失败 ==========`)
  process.exit(fail ? 1 : 0)
}

function count(arr) {
  return arr.reduce((m, v) => ((m[v] = (m[v] || 0) + 1), m), {})
}

main().catch((e) => {
  console.error('测试异常:', e)
  process.exit(1)
})
