#!/system/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# The preinstalled apps' special app-ops, which no default-permissions file
# grants: exact alarms (Etar asks for them at its first start, Notes for
# reminders) and all-files access (the file manager's first screen asks).
# Run by zz-kw-android.rc once the boot completed; the platform keeps them.

cmd appops set ws.xsoh.etar SCHEDULE_EXACT_ALARM allow
cmd appops set org.fossify.notes SCHEDULE_EXACT_ALARM allow
cmd appops set org.fossify.filemanager MANAGE_EXTERNAL_STORAGE allow
