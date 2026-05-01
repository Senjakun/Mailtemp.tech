@echo off
echo.
echo ##################################################################
echo 			 # OPEN ALL PORT #
echo ##################################################################

echo.
echo Membuat aturan firewall untuk mengizinkan semua port TCP masuk...
netsh advfirewall firewall add rule name="Allow All TCP Ports" dir=in action=allow protocol=TCP localport=0-65535

echo.
echo Membuat aturan firewall untuk mengizinkan semua port UDP masuk...
netsh advfirewall firewall add rule name="Allow All UDP Ports" dir=in action=allow protocol=UDP localport=0-65535

echo.
echo Selesai. Aturan firewall telah dibuat.
pause