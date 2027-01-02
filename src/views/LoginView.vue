<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Lock, LogIn, User } from 'lucide-vue-next'
import SolisLogo from '@/components/SolisLogo.vue'
import { useAppStore } from '@/stores/app'

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: { sitekey: string; callback: (token: string) => void; 'expired-callback'?: () => void },
      ) => string
      reset: (widgetId?: string) => void
    }
  }
}

const router = useRouter()
const store = useAppStore()

const username = ref('admin@solis.panel')
const password = ref('')
const turnstileToken = ref('')
const turnstileEl = ref<HTMLElement | null>(null)
const turnstileWidgetId = ref<string | undefined>()
const loading = ref(false)
const error = ref('')

const useCustomLogo = computed(() => {
  const url = store.siteSetting.faviconUrl?.trim()
  return Boolean(url && url !== '/favicon.svg' && url !== '/favicon.ico')
})

function mountTurnstile(siteKey: string) {
  if (!siteKey || !turnstileEl.value) return
  const renderWidget = () => {
    if (!window.turnstile || !turnstileEl.value) return
    turnstileWidgetId.value = window.turnstile.render(turnstileEl.value, {
      sitekey: siteKey,
      callback: (t) => {
        turnstileToken.value = t
      },
      'expired-callback': () => {
        turnstileToken.value = ''
      },
    })
  }

  if (window.turnstile) {
    renderWidget()
    return
  }
  const script = document.createElement('script')
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  script.async = true
  script.defer = true
  script.onload = renderWidget
  document.head.appendChild(script)
}

onMounted(async () => {
  await store.loadPublicSiteSetting()
  if (store.siteSetting.isEnableLoginCaptcha && store.siteSetting.turnstileSiteKey) {
    mountTurnstile(store.siteSetting.turnstileSiteKey)
  }
})

async function handleSubmit() {
  loading.value = true
  error.value = ''
  try {
    await store.login(username.value, password.value, turnstileToken.value || undefined)
    router.push('/')
  } catch (e) {
    error.value = e instanceof Error ? e.message : '登录失败，请检查账号和密码'
    if (window.turnstile && turnstileWidgetId.value) {
      window.turnstile.reset(turnstileWidgetId.value)
      turnstileToken.value = ''
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div
    class="relative flex min-h-screen items-center justify-center bg-cover bg-center p-4"
    :style="store.siteSetting.loginBgUrl ? { backgroundImage: `url(${store.siteSetting.loginBgUrl})` } : undefined"
  >
    <div v-if="store.siteSetting.loginBgUrl" class="pointer-events-none fixed inset-0 bg-black/50 backdrop-blur-[3px]" />

    <form class="sp-modal relative z-10 w-full max-w-sm space-y-6 p-7 sm:p-8" @submit.prevent="handleSubmit">
      <div class="flex flex-col items-center space-y-2.5 text-center">
        <img
          v-if="useCustomLogo"
          :src="store.siteSetting.faviconUrl"
          alt="Solis-Panel"
          class="h-14 w-14 rounded-2xl object-contain"
        />
        <SolisLogo v-else :size="56" />
        <div>
          <h1 class="text-xl font-bold tracking-tight text-text-main">{{ store.siteTitle }}</h1>
          <p class="mt-0.5 text-xs text-text-muted">云端导航与自托管数字仪表盘</p>
        </div>
      </div>

      <div v-if="error" class="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-300">
        {{ error }}
      </div>

      <div class="space-y-3.5">
        <div>
          <label class="mb-1.5 block text-xs font-medium text-text-muted">账号 / 邮箱</label>
          <div class="relative">
            <User class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              v-model="username"
              type="text"
              required
              class="sp-input !pl-9 text-sm"
              placeholder="admin@solis.panel"
            />
          </div>
        </div>
        <div>
          <label class="mb-1.5 block text-xs font-medium text-text-muted">登录密码</label>
          <div class="relative">
            <Lock class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              v-model="password"
              type="password"
              required
              class="sp-input !pl-9 text-sm"
              placeholder="请输入密码"
            />
          </div>
        </div>
      </div>

      <div
        v-if="store.siteSetting.isEnableLoginCaptcha && store.siteSetting.turnstileSiteKey"
        ref="turnstileEl"
        class="flex justify-center"
      />

      <button type="submit" class="sp-btn sp-btn-primary w-full py-2.5 text-sm" :disabled="loading">
        <LogIn class="h-4 w-4" />
        {{ loading ? '登录中...' : '登录面板' }}
      </button>

      <div class="border-t border-border-main pt-4 text-center">
        <router-link
          to="/"
          class="inline-flex items-center gap-1 text-xs text-text-muted transition hover:text-accent"
        >
          以访客模式浏览主页 <ArrowRight class="h-3.5 w-3.5" />
        </router-link>
      </div>
    </form>
  </div>
</template>
