import nightDrawer from './src/lib/theme/tailwind-plugin.js';

/**
 * Night drawer tokens (colour roles, type, radius, spacing, shadows, motion) come from the
 * nightDrawer plugin, built from src/lib/theme/tokens.js. No raw palette lives here.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./src/**/*.{html,js,svelte,ts}'],
  theme: {
    extend: {
      // Typography scale with line-height and letter-spacing
      fontSize: {
        'display': ['2.5rem', { lineHeight: '1.2', letterSpacing: '-0.02em', fontWeight: '700' }],
        'h1': ['2rem', { lineHeight: '1.25', letterSpacing: '-0.01em', fontWeight: '700' }],
        'h2': ['1.5rem', { lineHeight: '1.3', letterSpacing: '-0.01em', fontWeight: '600' }],
        'h3': ['1.25rem', { lineHeight: '1.4', fontWeight: '600' }],
        'h4': ['1.125rem', { lineHeight: '1.4', fontWeight: '600' }],
        'body-lg': ['1.125rem', { lineHeight: '1.6' }],
        'body-sm': ['0.875rem', { lineHeight: '1.5' }],
        'xs-tight': ['0.6875rem', { lineHeight: '1.4' }],  // 11px
        'sm-tight': ['0.8125rem', { lineHeight: '1.4' }],  // 13px
        'md-tight': ['0.9375rem', { lineHeight: '1.5' }],  // 15px
        'xxs': ['0.625rem', { lineHeight: '1.2' }],  // 10px
      },

      fontFamily: {
        sans: ['Libre Franklin', 'system-ui', 'sans-serif'],
        mono: ['Courier Prime', 'monospace'],
      },

      // Border radius scale
      borderRadius: {
        'lg': '0.75rem',   // 12px - inputs, small cards
        'xl': '1rem',      // 16px - buttons, medium cards
        '2xl': '1.25rem',  // 20px - large cards, modals
        '3xl': '1.5rem',   // 24px - hero elements
        '4xl': '1.75rem',  // 28px - extra large
        'pill': '0.875rem',  // 14px - pill shapes
      },

      // Extended spacing scale
      spacing: {
        '4.5': '1.125rem',  // 18px
        '5.5': '1.375rem',  // 22px
        '7.5': '1.875rem',  // 30px
        '8.5': '2.125rem',  // 34px
        '11': '2.75rem',    // 44px
        'touch': '2.75rem', // 44px - iOS minimum touch target
        'button-primary': '52px', // DESIGN.md button-primary height (and the Sidebar Scan button)
        'search-field': '50px', // DESIGN.md search-field height (the desk top bar's is 44px: touch)
        'sidebar': '252px', // DESIGN.md Desk layout: sidebar width
        'sidebar-inset': '10px', // DESIGN.md Desk layout: side padding of a sidebar entry row
        'top-bar-clearance': '5rem', // 80px: an anchor scrolled to lands below the sticky top bar / phone header
        'print-head': '384px', // the M110's print head, 384 dots: a tag row preview at one px per dot
      },

      // Min-height scale
      minHeight: {
        'touch': '2.75rem', // 44px - iOS minimum touch target
      },

      // Min-width scale
      minWidth: {
        'touch': '2.75rem', // 44px - iOS minimum touch target
      },

      // Max-width scale
      maxWidth: {
        'detail-pane': '620px', // DESIGN.md Cabinet panes: List and detail, the detail pane's width
      },

      // Z-index scale for layering
      zIndex: {
        'modal': '60',
        'overlay': '100',
      },

      // Refined shadows for dark mode
      boxShadow: {
        'sm': '0 0 0 1px rgba(255, 255, 255, 0.05)',
        'DEFAULT': '0 1px 2px 0 rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.05)',
        'md': '0 4px 6px -1px rgba(0, 0, 0, 0.4), 0 2px 4px -1px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.05)',
        'lg': '0 10px 15px -3px rgba(0, 0, 0, 0.5), 0 4px 6px -2px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.05)',
        'xl': '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.08)',
      },

      // Animation system
      animation: {
        'fade-in': 'fadeIn 0.25s ease-out',
        'slide-up': 'slideUp 0.25s ease-out',
        'slide-down': 'slideDown 0.25s ease-out',
        'scale-in': 'scaleIn 0.15s ease-out',
        'shimmer': 'shimmer 2s linear infinite',
        'pulse-slow': 'pulse 3s ease-in-out infinite',
        // Component-specific animations
        'pop': 'pop 300ms ease-out',
        'typing-dot': 'dotPulse 1.4s infinite ease-in-out both',
        'toast-in': 'toastSlideDown 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
        'toast-out': 'toastFadeOut 0.3s cubic-bezier(0.4, 0, 0.2, 1) forwards',
        'progress-shrink': 'progressShrink var(--duration, 4000ms) linear forwards',
        // Consolidated animations (moved from app.css)
        'draw-check': 'drawCheck 0.4s ease-out 0.2s forwards',
        'scale-up': 'scaleUp 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) forwards',
        'fade-slide-in': 'fadeSlideIn 0.3s ease-out forwards',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        // Component-specific keyframes
        pop: {
          '0%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.03)' },
          '100%': { transform: 'scale(1)' },
        },
        dotPulse: {
          '0%, 80%, 100%': { transform: 'scale(0)' },
          '40%': { transform: 'scale(1)' },
        },
        toastSlideDown: {
          from: { opacity: '0', transform: 'translateY(-100%) scale(0.95)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        toastFadeOut: {
          from: { opacity: '1', transform: 'translateY(0) scale(1)' },
          to: { opacity: '0', transform: 'translateY(-100%) scale(0.95)' },
        },
        progressShrink: {
          from: { width: '100%' },
          to: { width: '0%' },
        },
        // Consolidated keyframes (moved from app.css)
        drawCheck: {
          to: { strokeDashoffset: '0' },
        },
        scaleUp: {
          to: { transform: 'scale(1)' },
        },
        fadeSlideIn: {
          from: { opacity: '0', transform: 'translateX(-50%) translateY(10px)' },
          to: { opacity: '1', transform: 'translateX(-50%) translateY(0)' },
        },
      },

      // Transition durations
      transitionDuration: {
        'fast': '150ms',
        'DEFAULT': '250ms',
        'slow': '400ms',
      },
    },
  },
  plugins: [nightDrawer],
}
