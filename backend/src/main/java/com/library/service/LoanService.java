package com.library.service;

import com.library.dto.LoanDto;
import com.library.entity.BookCopy;
import com.library.entity.BookCopy.CopyStatus;
import com.library.entity.Loan;
import com.library.entity.Loan.LoanStatus;
import com.library.entity.Member;
import com.library.entity.Member.MemberStatus;
import com.library.repository.BookCopyRepository;
import com.library.repository.LoanRepository;
import com.library.repository.MemberRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

@Service
public class LoanService {

    private static final List<LoanStatus> OPEN_LOAN_STATUSES = List.of(LoanStatus.ACTIVE, LoanStatus.OVERDUE);

    private final LoanRepository loanRepository;
    private final BookCopyRepository bookCopyRepository;
    private final MemberRepository memberRepository;

    public LoanService(LoanRepository loanRepository,
                       BookCopyRepository bookCopyRepository,
                       MemberRepository memberRepository) {
        this.loanRepository = loanRepository;
        this.bookCopyRepository = bookCopyRepository;
        this.memberRepository = memberRepository;
    }

    @Transactional(readOnly = true)
    public List<LoanDto> getAll(LoanStatus status, Long memberId) {
        List<Loan> loans;
        if (status != null) {
            loans = loanRepository.findByLoanStatus(status);
            if (memberId != null) {
                loans = loans.stream().filter(l -> l.getMember().getMemberId().equals(memberId)).toList();
            }
        } else if (memberId != null) {
            loans = loanRepository.findByMemberMemberId(memberId);
        } else {
            loans = loanRepository.findAll();
        }
        return loans.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public LoanDto getById(Long id) {
        return toDto(findLoanOrThrow(id));
    }

    @Transactional
    public LoanDto create(LoanDto dto) {
        if (dto.getDueDate().isBefore(dto.getIssueDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "dueDate cannot be before issueDate.");
        }
        if (loanRepository.existsByLoanNumber(dto.getLoanNumber())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Loan number already exists: " + dto.getLoanNumber());
        }

        BookCopy copy = bookCopyRepository.findById(dto.getCopyId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "BookCopy not found: " + dto.getCopyId()));
        if (copy.getCopyStatus() != CopyStatus.AVAILABLE
                || loanRepository.existsByCopyCopyIdAndLoanStatusIn(copy.getCopyId(), OPEN_LOAN_STATUSES)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Copy is not available for loan: " + copy.getAccessionNumber());
        }

        Member member = memberRepository.findById(dto.getMemberId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found: " + dto.getMemberId()));
        if (member.getMemberStatus() != MemberStatus.ACTIVE) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Member is not ACTIVE: " + member.getMembershipNumber());
        }

        copy.setCopyStatus(CopyStatus.ISSUED);
        bookCopyRepository.save(copy);

        Loan loan = new Loan();
        loan.setLoanNumber(dto.getLoanNumber());
        loan.setCopy(copy);
        loan.setMember(member);
        loan.setIssueDate(dto.getIssueDate());
        loan.setDueDate(dto.getDueDate());
        loan.setReturnDate(null);
        loan.setLoanStatus(LoanStatus.ACTIVE);

        return toDto(loanRepository.save(loan));
    }

    @Transactional
    public LoanDto update(Long id, LoanDto dto) {
        if (dto.getDueDate().isBefore(dto.getIssueDate())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "dueDate cannot be before issueDate.");
        }

        Loan existing = findLoanOrThrow(id);
        if (existing.getLoanStatus() == LoanStatus.RETURNED
                && dto.getLoanStatus() != null
                && dto.getLoanStatus() != LoanStatus.RETURNED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Returned loans cannot be reopened; create a new loan instead.");
        }
        existing.setIssueDate(dto.getIssueDate());
        existing.setDueDate(dto.getDueDate());

        boolean returning = dto.getLoanStatus() == LoanStatus.RETURNED || dto.getReturnDate() != null;
        if (returning && existing.getLoanStatus() != LoanStatus.RETURNED) {
            existing.setReturnDate(dto.getReturnDate() != null ? dto.getReturnDate() : LocalDate.now());
            existing.setLoanStatus(LoanStatus.RETURNED);

            BookCopy copy = existing.getCopy();
            copy.setCopyStatus(Boolean.TRUE.equals(dto.getDamaged()) ? CopyStatus.MAINTENANCE : CopyStatus.AVAILABLE);
            bookCopyRepository.save(copy);
        } else if (dto.getLoanStatus() != null) {
            existing.setLoanStatus(dto.getLoanStatus());
        }

        return toDto(loanRepository.save(existing));
    }

    @Transactional
    public void delete(Long id) {
        Loan existing = findLoanOrThrow(id);
        if (existing.getLoanStatus() != LoanStatus.RETURNED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Return the loan before deleting it.");
        }
        loanRepository.delete(existing);
    }

    private Loan findLoanOrThrow(Long id) {
        return loanRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Loan not found: " + id));
    }

    private LoanDto toDto(Loan loan) {
        LoanDto dto = new LoanDto();
        dto.setLoanId(loan.getLoanId());
        dto.setLoanNumber(loan.getLoanNumber());
        dto.setCopyId(loan.getCopy().getCopyId());
        dto.setMemberId(loan.getMember().getMemberId());
        dto.setIssueDate(loan.getIssueDate());
        dto.setDueDate(loan.getDueDate());
        dto.setReturnDate(loan.getReturnDate());
        dto.setLoanStatus(loan.getLoanStatus());
        return dto;
    }
}
