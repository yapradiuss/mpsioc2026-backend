<?php
ini_set("display_errors", 0);
header('Access-Control-Allow-Origin: *');

require_once '../hscms/model/device.class.php';
require_once '../hscms/model/redis_conf.php';
require_once './curlaction.php';

if (isset($_POST['token'])) {
        $hex_username = $_POST['token'];
} else {
        $hex_username = null;
}

if (isset($_POST['devid'])) {
        $deviceid = $_POST['devid'];
} else {
        $deviceid = null;
}

$bUserValid = (is_null($hex_username) || empty($hex_username));
$bDeviceValid = (is_null($deviceid) || empty($deviceid));

if ($bUserValid || $bDeviceValid ) {
        $returnarr = array('status'=>'201', 'msg'=>'Invalid Parameter!');
        echo str_replace("\\/", "/",  json_encode($returnarr));
        return;
}

function binaryToString($binary) {
        $binaries = explode(' ', $binary);
        $string = null;

        foreach ($binaries as $binary) {
                $string .= pack('H*', dechex(bindec($binary)));
        }

        return $string;
}

$en_username = hex2bin($hex_username);

if (!$en_username) {
        $returnarr = array('status'=>'202', 'msg'=>'Invalid Token!');
        echo str_replace("\\/", "/",  json_encode($returnarr));
        return;
}

// Store the cipher method
$ciphering = "AES-128-CTR";

// Use OpenSSl Encryption method
$iv_length = openssl_cipher_iv_length($ciphering);
$options = 0;

// Non-NULL Initialization Vector for decryption
$decryption_iv = '1234567891011121';

// Store the decryption key
$decryption_key = "AmySlyHsc";
// Use openssl_decrypt() function to decrypt the data
$bin_username = openssl_decrypt ($en_username, $ciphering, $decryption_key, $options, $decryption_iv);
$username = binaryToString($bin_username);

if (strlen($username) < 2) {
        $returnarr = array('status'=>'203', 'msg'=>'Invalid Token!');
        echo str_replace("\\/", "/",  json_encode($returnarr));
        return;
}

$device = new device();
$devicedata = $device->all_client_device($username);

if ($devicedata) {
        $founddata = 0;

        for ($i = 0; $i < count($devicedata); $i++) {
                if ($devicedata[$i]['hid'] == $deviceid) {
                        if (!empty($devicedata[$i]['dataserver'])) {
                                $iparr = explode(':', $devicedata[$i]['dataserver']);
                                $iparr[1] = substr($iparr[1], 2);
                        }

                        $url = 'http://'.$iparr[1].':10100/GetSnapshotPic?deviceid='.$devicedata[$i]['hid'].'&serverip='.$iparr[1];
                        $data = json_decode(curl_post($url , ['deviceid'=>$devicedata[$i]['hid'], 'serverip'=>$iparr[1]]), true);

                        if ($data['status'] == 200) {
                                $returnarr  = array('status'=>'200', 'deviceid'=>$devicedata[$i]['hid'], 'devicename'=>$devicedata[$i]['name'], 'picBase64'=>$data['picBase64']);
                        } else {
                                $returnarr  = array('status'=>'204', 'msg'=>'Device Offline', 'data'=>$data['err']);
                        }

                        $founddata = 1;
                }
        }

        if ($founddata == 0) {
                $returnarr  = array('status'=>'205', 'msg'=>'No Device Available', 'data'=>'');
        }
} else {
        $returnarr  = array('status'=>'206', 'msg'=>'No Device Available', 'data'=>'');
}

echo str_replace("\\/", "/",  json_encode($returnarr));
?>
                       