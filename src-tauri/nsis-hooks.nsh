!macro NSIS_HOOK_POSTINSTALL
  ; Notify Windows Explorer to flush Shell Icon Cache immediately after install/upgrade
  System::Call 'shell32.dll::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
