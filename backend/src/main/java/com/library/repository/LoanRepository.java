package com.library.repository;

import com.library.entity.Loan;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Collection;
import java.util.List;

public interface LoanRepository extends JpaRepository<Loan, Long> {
    boolean existsByLoanNumber(String loanNumber);
    boolean existsByCopyCopyId(Long copyId);
    boolean existsByCopyCopyIdAndLoanStatusIn(Long copyId, Collection<Loan.LoanStatus> statuses);
    boolean existsByMemberMemberId(Long memberId);
    boolean existsByMemberMemberIdAndLoanStatusIn(Long memberId, Collection<Loan.LoanStatus> statuses);
    List<Loan> findByLoanStatus(Loan.LoanStatus loanStatus);
    List<Loan> findByMemberMemberId(Long memberId);
}
