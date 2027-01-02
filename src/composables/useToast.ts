import { ref } from 'vue'

export interface ToastItem {
  id: number
  type: 'success' | 'error' | 'info'
  message: string
}

export interface ConfirmState {
  open: boolean
  title: string
  message: string
  confirmText: string
  danger: boolean
  resolve: ((ok: boolean) => void) | null
}

const toasts = ref<ToastItem[]>([])
let nextToastId = 1

const confirmState = ref<ConfirmState>({
  open: false,
  title: '',
  message: '',
  confirmText: '确认',
  danger: false,
  resolve: null,
})

export function pushToast(message: string, type: ToastItem['type'] = 'success', duration = 3200) {
  const id = nextToastId++
  toasts.value = [...toasts.value.slice(-4), { id, type, message }]
  window.setTimeout(() => {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }, duration)
}

export function dismissToast(id: number) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
}

export function askConfirm(options: {
  title: string
  message: string
  confirmText?: string
  danger?: boolean
}): Promise<boolean> {
  return new Promise((resolve) => {
    confirmState.value = {
      open: true,
      title: options.title,
      message: options.message,
      confirmText: options.confirmText || '确认',
      danger: Boolean(options.danger),
      resolve,
    }
  })
}

export function resolveConfirm(result: boolean) {
  const resolver = confirmState.value.resolve
  confirmState.value = {
    open: false,
    title: '',
    message: '',
    confirmText: '确认',
    danger: false,
    resolve: null,
  }
  resolver?.(result)
}

export function useToast() {
  return {
    toasts,
    confirmState,
    success: (msg: string) => pushToast(msg, 'success'),
    error: (msg: string) => pushToast(msg, 'error', 4200),
    info: (msg: string) => pushToast(msg, 'info'),
    dismiss: dismissToast,
    confirm: askConfirm,
  }
}
