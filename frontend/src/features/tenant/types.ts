export type Product = {
  id: number
  name: string
  category: string
  price: number | string
  cost_price?: number | string | null
  current_stock: number
  description: string | null
  image_url: string | null
}

export type User = {
  id: number
  name: string
  email: string
  role: 'customer' | 'kasir' | 'owner'
  tenant_slug: string
  avatar_url?: string | null
}

export type TenantConfig = {
  feature_flags: {
    pos_cashier: boolean
    stock_forecast: boolean
    custom_orders: boolean
    cake_3d_viewer: boolean
    whatsapp_webhook: boolean
  }
  landing_page: {
    brand_name: string
    tagline: string
    logo_url?: string | null
    primary_color: string
    hero_title: string
    hero_subtitle: string
    cta_text: string
    show_catalog: boolean
    phone_number?: string | null
    address?: string | null
    opening_hours?: string | null
  }
  pos_theme: {
    header_color: string
    accent_color: string
  }
  dashboard_theme: {
    header_color: string
    sidebar_color: string
    accent_color: string
    brand_name: string
    sidebar_subtitle: string
    header_label: string
    overview_title: string
  }
}

export type TenantData = {
  id: number
  slug: string
  brand_name: string
  profile: string | null
  is_setup_completed: boolean
}

export type TenantContextValue = {
  tenant: TenantData
  config: TenantConfig
  reloadConfig: () => Promise<void>
}
