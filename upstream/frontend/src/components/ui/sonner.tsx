"use client"

import { useTheme } from "@/providers/ThemeProvider"
import { Toaster as Sonner, ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const { appearance } = useTheme()

  return (
    <Sonner
      theme={appearance}
      position="top-right"
      offset={16}
      mobileOffset={12}
      className="toaster group"
      toastOptions={{ className: "luna-toast" }}
      {...props}
    />
  )
}

export { Toaster }
