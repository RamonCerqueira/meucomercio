<?php
// Apply after composer install. Fail closed if the pinned transport changes.
$path='/opt/mc-fiscal/vendor/nfephp-org/sped-common/src/Soap/SoapCurl.php';
$source=file_get_contents($path);
foreach (['CURLOPT_SSL_VERIFYPEER'=>1,'CURLOPT_SSL_VERIFYHOST'=>2] as $option=>$value) {
    $source=str_replace($option.', 0)', $option.', '.$value.')',$source);
    if (strpos($source,$option.', '.$value.')')===false) exit(1);
}
file_put_contents($path,$source,LOCK_EX);

