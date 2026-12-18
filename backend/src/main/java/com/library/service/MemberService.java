package com.library.service;

import com.library.entity.Loan.LoanStatus;
import com.library.entity.Member;
import com.library.entity.Member.MemberStatus;
import com.library.repository.LoanRepository;
import com.library.repository.MemberRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;

@Service
public class MemberService {

    private static final List<LoanStatus> OPEN_LOAN_STATUSES = List.of(LoanStatus.ACTIVE, LoanStatus.OVERDUE);

    private final MemberRepository memberRepository;
    private final LoanRepository loanRepository;

    public MemberService(MemberRepository memberRepository, LoanRepository loanRepository) {
        this.memberRepository = memberRepository;
        this.loanRepository = loanRepository;
    }

    @Transactional(readOnly = true)
    public List<Member> getAll(MemberStatus status, String q) {
        if (q != null && !q.isBlank()) {
            List<Member> matches = memberRepository
                    .findByFullNameContainingIgnoreCaseOrMembershipNumberContainingIgnoreCaseOrEmailContainingIgnoreCase(
                            q, q, q);
            if (status != null) {
                return matches.stream().filter(m -> m.getMemberStatus() == status).toList();
            }
            return matches;
        }
        if (status != null) {
            return memberRepository.findByMemberStatus(status);
        }
        return memberRepository.findAll();
    }

    @Transactional(readOnly = true)
    public Member getById(Long id) {
        return memberRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found: " + id));
    }

    @Transactional
    public Member create(Member member) {
        if (memberRepository.existsByMembershipNumber(member.getMembershipNumber())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Membership number already exists: " + member.getMembershipNumber());
        }
        if (memberRepository.existsByEmail(member.getEmail())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already exists: " + member.getEmail());
        }
        member.setMemberId(null);
        if (member.getJoinDate() == null) {
            member.setJoinDate(LocalDate.now());
        }
        if (member.getMemberStatus() == null) {
            member.setMemberStatus(MemberStatus.ACTIVE);
        }
        return memberRepository.save(member);
    }

    @Transactional
    public Member update(Long id, Member updated) {
        Member existing = getById(id);

        if (memberRepository.existsByMembershipNumberAndMemberIdNot(updated.getMembershipNumber(), id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Membership number already exists: " + updated.getMembershipNumber());
        }
        if (memberRepository.existsByEmailAndMemberIdNot(updated.getEmail(), id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already exists: " + updated.getEmail());
        }

        existing.setMembershipNumber(updated.getMembershipNumber());
        existing.setFullName(updated.getFullName());
        existing.setEmail(updated.getEmail());
        existing.setPhone(updated.getPhone());
        if (updated.getJoinDate() != null) {
            existing.setJoinDate(updated.getJoinDate());
        }
        if (updated.getMemberStatus() != null) {
            existing.setMemberStatus(updated.getMemberStatus());
        }

        return memberRepository.save(existing);
    }

    @Transactional
    public void delete(Long id) {
        Member existing = getById(id);
        if (loanRepository.existsByMemberMemberIdAndLoanStatusIn(id, OPEN_LOAN_STATUSES)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Cannot delete member with active loans: " + existing.getMembershipNumber());
        }
        memberRepository.delete(existing);
    }
}
