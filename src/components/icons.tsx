import type { SVGProps } from 'react'
import type { Tool } from '../types'

type IconProps = SVGProps<SVGSVGElement>

function Svg({ children, ...props }: IconProps) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export function ToolIcon({ tool, ...props }: IconProps & { tool: Tool }) {
  if (tool === 'select') {
    return (
      <Svg {...props}>
        <path d="M5 3.5 18.5 10l-6 2.3L9.2 19 5 3.5Z" />
      </Svg>
    )
  }
  if (tool === 'rectangle') {
    return (
      <Svg {...props}>
        <rect x="4" y="5.5" width="16" height="13" rx="1.6" />
      </Svg>
    )
  }
  if (tool === 'ellipse') {
    return (
      <Svg {...props}>
        <ellipse cx="12" cy="12" rx="8.4" ry="6.5" />
      </Svg>
    )
  }
  if (tool === 'line') {
    return (
      <Svg {...props}>
        <path d="M5 19 19 5" />
      </Svg>
    )
  }
  if (tool === 'arrow') {
    return (
      <Svg {...props}>
        <path d="M5 19 19 5M12 5h7v7" />
      </Svg>
    )
  }
  if (tool === 'freedraw') {
    return (
      <Svg {...props}>
        <path d="M3.5 17.5c2.3-4.3 4.4-5 5.7-1.7 1.1 2.9 2.8 3.6 4.2.2 1.9-4.5 2.6-8.3 7.1-9.5" />
      </Svg>
    )
  }
  return (
    <Svg {...props}>
      <path d="M5 6V4h14v2M12 4v16M8.5 20h7" />
    </Svg>
  )
}

export function UploadIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 20h14" />
    </Svg>
  )
}

export function DownloadIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5M5 20h14" />
    </Svg>
  )
}

export function ImageIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="8.5" cy="9" r="1.4" />
      <path d="m5 17 4.4-4.3 3.2 3 2.3-2.4 4.1 3.7" />
    </Svg>
  )
}

export function MinusIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5 12h14" />
    </Svg>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  )
}

export function ExitIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 4H5.5v16H10M14.5 8l4 4-4 4M18.5 12H9" />
    </Svg>
  )
}

export function TrashIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
    </Svg>
  )
}

export function BrandMark(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m4 20 .9-4.6L16.5 3.8a2.2 2.2 0 0 1 3.1 3.1L8 18.5 4 20Z" />
      <path d="m14.7 5.4 3.2 3.2M4.9 15.4l3.1 3.1" />
      <path d="M3 3.8h2.2M4.1 2.7v2.2M19.2 18v2M18.2 19h2" />
    </Svg>
  )
}
