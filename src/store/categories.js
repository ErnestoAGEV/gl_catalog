import { state, emit, createStoreError } from './state.js'
import { supabase } from '../core/supabase.js'
import { ensureAdminAccess } from './auth.js'
import { renamePromotionCategory } from './promotions.js'
import { resizeForUpload } from '../utils/resizeImage.js'

export async function loadCategories() {
  if (!supabase) return

  const CACHE_KEY = 'gl_categories_cache'
  const CACHE_TS_KEY = 'gl_categories_cache_ts'
  const CACHE_TTL = 60 * 60 * 1000

  try {
    const cached = localStorage.getItem(CACHE_KEY)
    const cacheTs = localStorage.getItem(CACHE_TS_KEY)
    if (cached && cacheTs && Date.now() - parseInt(cacheTs, 10) < CACHE_TTL) {
      state.categories = JSON.parse(cached)
      emit()
      loadCategoriesFromSupabase(true)
      return
    }
  } catch { /* ignore */ }

  await loadCategoriesFromSupabase(false)
}

async function loadCategoriesFromSupabase(isBackground = false) {
  if (!supabase) return
  try {
    const previousJson = isBackground ? JSON.stringify(state.categories) : null
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('display_order', { ascending: true })
    if (error) throw error
    if (data) {
      state.categories = data
      try {
        localStorage.setItem('gl_categories_cache', JSON.stringify(data))
        localStorage.setItem('gl_categories_cache_ts', Date.now().toString())
      } catch { /* ignore */ }
      if (!isBackground || JSON.stringify(data) !== previousJson) {
        emit()
      }
    }
  } catch (err) {
    if (import.meta.env.DEV) console.error('Error loading categories:', err)
  }
}

export function getCategories() {
  return state.categories
}

export function getActiveCategories() {
  return state.categories.filter(c => c.active)
}

export function getCategoryNames() {
  return state.categories.filter(c => c.active).map(c => c.name)
}

export async function addCategory(name) {
  if (!supabase) return { error: createStoreError('No hay conexión.', 'SUPABASE_UNAVAILABLE') }
  const access = await ensureAdminAccess()
  if (!access.ok) return { error: access.error }

  const maxOrder = state.categories.reduce((max, c) => Math.max(max, c.display_order || 0), 0)

  const { data, error } = await supabase
    .from('categories')
    .insert({ name: name.trim(), display_order: maxOrder + 1, active: true })
    .select()
    .single()
  if (error) return { error }

  state.categories.push(data)
  state.categories.sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
  emit()
  return { data }
}

export async function updateCategory(id, updates) {
  if (!supabase) return { error: createStoreError('No hay conexión.', 'SUPABASE_UNAVAILABLE') }
  const access = await ensureAdminAccess()
  if (!access.ok) return { error: access.error }

  const oldName = state.categories.find(c => c.id === id)?.name
  const { error } = await supabase.from('categories').update(updates).eq('id', id)
  if (error) return { error }

  // Los productos guardan la categoria por nombre (type): sin esto, al renombrar se quedaban fuera del catalogo.
  if (updates.name && oldName && updates.name !== oldName) {
    const { error: productsError } = await supabase.from('products').update({ type: updates.name }).eq('type', oldName)
    if (productsError) {
      // Sin revertir, tras recargar ya no habria forma de volver a mover esos productos.
      await supabase.from('categories').update({ name: oldName }).eq('id', id)
      return { error: productsError }
    }
    state.products.forEach(p => { if (p.type === oldName) p.type = updates.name })
    // Las promos tambien nombran categorias: sin esto la promo dejaba de aplicar en silencio
    await renamePromotionCategory(oldName, updates.name)
  }

  const idx = state.categories.findIndex(c => c.id === id)
  if (idx !== -1) {
    state.categories[idx] = { ...state.categories[idx], ...updates }
    state.categories.sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
  }
  emit()
  return { error: null }
}

/** Sube la foto del circulo de una categoria (300px JPEG) y devuelve su URL publica. */
export async function uploadCategoryImage(original) {
  if (!supabase) return { url: null, error: 'No hay conexion con la base de datos.' }
  const access = await ensureAdminAccess()
  if (!access.ok) return { url: null, error: access.error }

  const file = await resizeForUpload(original, { maxSide: 300 })
  // Si no se pudo reducir se devolvio el original: no lo subimos (cache de un año en bucket publico).
  if (file.size > 200_000) return { url: null, error: 'La foto no se pudo reducir. Usa JPG o PNG.' }
  const safeName = file.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .toLowerCase()
  const { data, error } = await supabase.storage
    .from('site-content')
    .upload(`categorias/${Date.now()}-${safeName || 'image.jpg'}`, file, {
      cacheControl: '31536000', // inmutable: el nombre lleva Date.now()
      upsert: false
    })
  if (error) return { url: null, error: error.message || 'No se pudo subir la foto.' }

  const { data: { publicUrl } } = supabase.storage.from('site-content').getPublicUrl(data.path)
  return { url: publicUrl, error: null }
}

export async function deleteCategory(id) {
  if (!supabase) return { error: createStoreError('No hay conexión.', 'SUPABASE_UNAVAILABLE') }
  const access = await ensureAdminAccess()
  if (!access.ok) return { error: access.error }

  const { error } = await supabase.from('categories').delete().eq('id', id)
  if (error) return { error }

  state.categories = state.categories.filter(c => c.id !== id)
  emit()
  return { error: null }
}

export async function reorderCategories(orderedIds) {
  if (!supabase) return { error: createStoreError('No hay conexión.', 'SUPABASE_UNAVAILABLE') }
  const access = await ensureAdminAccess()
  if (!access.ok) return { error: access.error }

  const updates = orderedIds.map((id, i) => ({ id, display_order: i + 1 }))

  for (const u of updates) {
    const { error } = await supabase.from('categories').update({ display_order: u.display_order }).eq('id', u.id)
    if (error) {
      // A medio camino quedan ordenes repetidos: se relee lo que de verdad quedo guardado.
      await loadCategoriesFromSupabase()
      return { error }
    }
  }

  for (const u of updates) {
    const cat = state.categories.find(c => c.id === u.id)
    if (cat) cat.display_order = u.display_order
  }
  state.categories.sort((a, b) => (a.display_order || 0) - (b.display_order || 0))
  emit()
  return { error: null }
}
