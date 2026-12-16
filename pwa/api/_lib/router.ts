import acceptProposal from '../_handlers/accept-proposal.js';
import blobRead from '../_handlers/blob-read.js';
import blobToken from '../_handlers/blob-token.js';
import caseProposals from '../_handlers/case-proposals.js';
import createProposalChat from '../_handlers/create-proposal-chat.js';
import deleteAccount from '../_handlers/delete-account.js';
import lawyerVerificationSubmit from '../_handlers/lawyer-verification-submit.js';
import myProposals from '../_handlers/my-proposals.js';
import publicProfile from '../_handlers/public-profile.js';
import searchAdvocates from '../_handlers/search-advocates.js';
import submitCreditPurchase from '../_handlers/submit-credit-purchase.js';
import submitProposal from '../_handlers/submit-proposal.js';
import submitRating from '../_handlers/submit-rating.js';
import submitReport from '../_handlers/submit-report.js';
import updateCase from '../_handlers/update-case.js';
import updateProposal from '../_handlers/update-proposal.js';

const routes: Record<string, (req: any, res: any) => any> = {
  'accept-proposal': acceptProposal,
  'blob-read': blobRead,
  'blob-token': blobToken,
  'case-proposals': caseProposals,
  'create-proposal-chat': createProposalChat,
  'delete-account': deleteAccount,
  'lawyer-verification-submit': lawyerVerificationSubmit,
  'my-proposals': myProposals,
  'public-profile': publicProfile,
  'search-advocates': searchAdvocates,
  'submit-credit-purchase': submitCreditPurchase,
  'submit-proposal': submitProposal,
  'submit-rating': submitRating,
  'submit-report': submitReport,
  'update-case': updateCase,
  'update-proposal': updateProposal,
};

const routeFromRequest = (req: any): string => {
  const rawPath = req.query?.path;
  const fromQuery = Array.isArray(rawPath)
    ? rawPath.join('/')
    : typeof rawPath === 'string'
      ? rawPath
      : '';

  let fromUrl = '';
  if (typeof req.url === 'string' && req.url) {
    try {
      const pathname = req.url.startsWith('http')
        ? new URL(req.url).pathname
        : req.url.split('?')[0];
      fromUrl = decodeURIComponent(pathname);
    } catch {
      fromUrl = req.url.split('?')[0];
    }
  }

  return (fromQuery || fromUrl)
    .replace(/^\/api\/?/, '')
    .replace(/^\/+|\/+$/g, '');
};

export default async function handler(req: any, res: any) {
  const route = routeFromRequest(req);
  const routeHandler = routes[route];

  if (!routeHandler) {
    return res.status(404).json({ code: 'not-found', message: 'Not found.' });
  }

  return routeHandler(req, res);
}
