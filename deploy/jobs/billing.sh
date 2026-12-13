#!/bin/sh
set -eu
wget -qO- --header="Authorization: Bearer ${CRON_SECRET}" --post-data='' http://admin:3000/api/internal/billing
echo
