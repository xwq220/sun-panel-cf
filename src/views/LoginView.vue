<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { LogIn } from 'lucide-vue-next'
import { useAppStore } from '@/stores/app'

const router = useRouter()
const store = useAppStore()

const username = ref('admin@sun.panel')
const password = ref('')
const loading = ref(false)
const error = ref('')

async function handleSubmit() {
  loading.value = true
  error.value = ''
  try {
    await store.login(username.value, password.value)
    router.push('/')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Login failed'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center p-4">
    <form class="sp-glass w-full max-w-sm p-7 space-y-5" @submit.prevent="handleSubmit">
      <div class="flex flex-col items-center text-center space-y-2">
        <img src="/logo.png" alt="Sun-Panel CF" class="h-12 w-12 rounded-xl object-contain" />
        <h1 class="text-xl font-bold">{{ store.siteTitle }}</h1>
        <p class="text-xs text-text-muted">Cloudflare Workers + D1 + R2 + KV</p>
      </div>

      <div v-if="error" class="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
        {{ error }}
      </div>

      <div class="space-y-3">
        <div>
          <label class="block text-xs text-text-muted mb-1">Username / Email</label>
          <input v-model="username" type="text" required class="sp-input text-sm" placeholder="admin@sun.panel" />
        </div>
        <div>
          <label class="block text-xs text-text-muted mb-1">Password</label>
          <input v-model="password" type="password" required class="sp-input text-sm" placeholder="Enter password" />
        </div>
      </div>

      <button type="submit" class="sp-btn sp-btn-primary w-full py-2.5" :disabled="loading">
        <LogIn class="h-4 w-4" />
        {{ loading ? 'Signing in...' : 'Sign In' }}
      </button>

      <div class="text-center">
        <router-link to="/" class="text-xs text-text-muted hover:text-accent">
          Continue as guest &rarr;
        </router-link>
      </div>
    </form>
  </div>
</template>
