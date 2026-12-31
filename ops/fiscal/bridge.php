<?php
declare(strict_types=1);
require '/opt/mc-fiscal/vendor/autoload.php';
use NFePHP\Common\Certificate;
use NFePHP\Common\Signer;
use NFePHP\NFe\Tools;
use NFePHP\NFe\Complements;
function xmlDoc(string $xml): DOMDocument {
    if (preg_match('/<!DOCTYPE|<!ENTITY/i',$xml)) throw new DomainException('XML contém declaração indevida.');
    $doc=new DOMDocument(); if (!$doc->loadXML($xml,LIBXML_NONET)) throw new DomainException('XML inválido.');
    return $doc;
}
function one(DOMXPath $x,string $path): string {
    $nodes=$x->query($path);
    if ($nodes->length!==1) throw new DomainException('Estrutura fiscal inválida.');
    return trim($nodes->item(0)->nodeValue);
}
function processFiscal(array $r): array {
    $a=$r['action']; $cfg=$r['config']; $vault=$r['vault'];
    $cert=Certificate::readPfx(base64_decode($vault['pfx'],true),$vault['password']);
    if ($cert->getCnpj()!==$cfg['cnpj'] || $cert->isExpired()) throw new DomainException('Confira o titular e a validade do A1.');
    if ($a==='credential') return ['valid'=>true];
    $env=$a==='verify'?1:(int)$vault['environment'];
    $tools=new Tools(json_encode(['atualizacao'=>date('Y-m-d H:i:s'),'tpAmb'=>$env,'razaosocial'=>$cfg['name'],'siglaUF'=>$cfg['uf'],'cnpj'=>$cfg['cnpj'],'schemes'=>'PL_010_V1.30','versao'=>'4.00','tokenIBPT'=>'','CSC'=>$vault['csc'],'CSCid'=>$vault['cscId']]),$cert);
    $tools->model((int)$r['model']);
    umask(0077);
    $soap=new \NFePHP\Common\Soap\SoapCurl($cert);
    $soap->loadCA('/opt/mc-fiscal/tls-ca.pem');
    $soap->setTemporaryFolder('/etc/mc-fiscal/tmp');
    $soap->setEncriptPrivateKey(true);
    $soap->timeout(8);
    $tools->loadSoapClass($soap);
    if ($a==='sign') return ['signed'=>$tools->signNFe($r['xml'])];
    if ($a==='verify'){
       $doc=xmlDoc($r['xml']); $x=new DOMXPath($doc); $x->registerNamespace('n','http://www.portalfiscal.inf.br/nfe');$x->registerNamespace('d','http://www.w3.org/2000/09/xmldsig#');
       $base='/n:nfeProc/n:NFe';
       if(!$doc->schemaValidate('/opt/mc-fiscal/vendor/nfephp-org/sped-nfe/schemes/PL_010_V1.30/procNFe_v4.00.xsd'))throw new DomainException('XML de entrada incompatível com o esquema fiscal.');
       $key=$r['key'];
       if(one($x,$base.'/n:infNFe/@Id')!=='NFe'.$key || one($x,$base.'/d:Signature/d:SignedInfo/d:Reference/@URI')!=='#NFe'.$key || $x->query('//*[local-name()="infNFe" or local-name()="Signature"]')->length!==2)throw new DomainException('Referência da assinatura inválida.');
       $signed=$doc->saveXML($x->query($base)->item(0));
       if(!Signer::isSigned($signed,'infNFe'))throw new DomainException('Assinatura do XML inválida.');
       $encoded=one($x,$base.'/d:Signature/d:KeyInfo/d:X509Data/d:X509Certificate');
       $pem="-----BEGIN CERTIFICATE-----\n".chunk_split(preg_replace('/\s+/','',$encoded),64,"\n")."-----END CERTIFICATE-----\n";
       $issuer=one($x,$base.'/n:infNFe/n:emit/n:CNPJ');
       $signer=new \NFePHP\Common\Certificate\PublicKey($pem);
       if(substr($signer->cnpj(),0,8)!==substr($issuer,0,8))throw new DomainException('Certificado incompatível com o emitente.');
       $issued=strtotime(one($x,$base.'/n:infNFe/n:ide/n:dhEmi'));
       if(!$issued)throw new DomainException('Data de emissão inválida.');
       $pipes=[];$proc=proc_open(['/usr/bin/openssl','verify','-attime',(string)$issued,'-CAfile','/opt/mc-fiscal/icp-roots.pem','-untrusted','/opt/mc-fiscal/icp-acs.pem'],[['pipe','r'],['file','/dev/null','w'],['file','/dev/null','w']],$pipes);
       if(!is_resource($proc))throw new DomainException('Verificador ICP-Brasil indisponível.');
       fwrite($pipes[0],$pem);fclose($pipes[0]);
       if(proc_close($proc)!==0)throw new DomainException('A cadeia do certificado não foi validada na ICP-Brasil.');
       $digest=one($x,$base.'/d:Signature/d:SignedInfo/d:Reference/d:DigestValue');
    }
    $response=$a==='send'?$tools->sefazEnviaLote([$r['xml']],$r['lot'],1):$tools->sefazConsultaChave($r['key'],$env);
    $doc=xmlDoc($response);$x=new DOMXPath($doc);$x->registerNamespace('n','http://www.portalfiscal.inf.br/nfe');
    $root=$a==='send'?'//n:retEnviNFe':'//n:retConsSitNFe';
    $code=one($x,$root.'/n:cStat');$reason=one($x,$root.'/n:xMotivo');
    $protocol=$root.'/n:protNFe/n:infProt';
    if(($a==='send'&&$code==='104')||in_array($code,['100','150'],true)){
      $code=one($x,$protocol.'/n:cStat');$reason=one($x,$protocol.'/n:xMotivo');
      if(in_array($code,['100','150'],true)){
        if(one($x,$protocol.'/n:chNFe')!==$r['key']||one($x,$protocol.'/n:tpAmb')!==(string)$env)throw new DomainException('Protocolo incompatível.');
        if($a==='verify'&&(one($x,$protocol.'/n:digVal')!==$digest||one($x,$protocol.'/n:nProt')!==$r['protocol']))throw new DomainException('Digest ou protocolo divergente da SEFAZ.');
        return ['code'=>$code,'reason'=>$reason,'authorized'=>true,'protocol'=>one($x,$protocol.'/n:nProt'),'xml'=>$a==='verify'?null:Complements::toAuthorize($r['xml'],$response)];
      }
    }
    return ['code'=>$code,'reason'=>$reason,'authorized'=>false];
}
libxml_use_internal_errors(true);
try { echo json_encode(processFiscal(json_decode(stream_get_contents(STDIN),true,512,JSON_THROW_ON_ERROR)),JSON_THROW_ON_ERROR); }
catch (Throwable $e){echo json_encode(['error'=>$e instanceof DomainException?$e->getMessage():'Falha na validação, no certificado ou na comunicação com a SEFAZ.']);}

