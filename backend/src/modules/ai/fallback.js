export function temporaryFailure(error) {
  const status = Number(error?.status ?? error?.response?.status);
  return (status >= 500 && status < 600) || error?.name === 'TimeoutError' ||
    ['AI_TIMEOUT','ETIMEDOUT','UND_ERR_HEADERS_TIMEOUT'].includes(error?.code ?? error?.message);
}
export function isNetworkFailure(error){
 if(error?.status || error?.response?.status)return false;
 return ['ENOTFOUND','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','ECONNREFUSED','ECONNRESET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET'].includes(error?.code)||['ENOTFOUND','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','ECONNREFUSED','ECONNRESET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET'].includes(error?.cause?.code);
}
