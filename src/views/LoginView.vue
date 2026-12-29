<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { LogIn } from 'lucide-vue-next'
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
    <div v-if="store.siteSetting.loginBgUrl" class="pointer-events-none fixed inset-0 bg-black/45 backdrop-blur-[2px]" />

    <form class="sp-glass relative z-10 w-full max-w-sm space-y-5 p-7" @submit.prevent="handleSubmit">
      <div class="flex flex-col items-center space-y-2 text-center">
        <img :src="store.siteSetting.faviconUrl || '/logo.png'" alt="Solis-Panel" class="h-12 w-12 rounded-xl object-contain" />
        <h1 class="text-xl font-bold">{{ store.siteTitle }}</h1>
        <p class="text-xs text-text-muted">Cloudflare Workers + D1 + 可选 R2 / KV</p>
      </div>

      <div v-if="error" class="rounded-lg bg-red-500/15 px-3 py-2 text-xs text-red-300">
        {{ error }}
      </div>

      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs text-text-muted">用户名 / 邮箱</label>
          <input v-model="username" type="text" required class="sp-input text-sm" placeholder="admin@solis.panel" />
        </div>
        <div>
          <label class="mb-1 block text-xs text-text-muted">密码</label>
          <input v-model="password" type="password" required class="sp-input text-sm" placeholder="请输入登录密码" />
        </div>
      </div>

      <div v-if="store.siteSetting.isEnableLoginCaptcha && store.siteSetting.turnstileSiteKey" ref="turnstileEl" class="flex justify-center" />

      <button type="submit" class="sp-btn sp-btn-primary w-full py-2.5" :disabled="loading">
        <LogIn class="h-4 w-4" />
        {{ loading ? '登录中...' : '立即登录' }}
      </button>

      <div class="text-center">
        <router-link to="/" class="text-xs text-text-muted hover:text-accent">
          以访客模式浏览主页 &rarr;
        </router-link>
      </div>
    </form>
  </div>
</template>
